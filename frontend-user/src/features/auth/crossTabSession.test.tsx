import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { AxiosError } from "axios";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { queryClient } from "../../lib/queryClient";
import { queryKeys } from "../../lib/queryKeys";
import { userApi, expenseApi } from "../../lib/axios";
import { useAuthStore, type SessionUser } from "../../store/authStore";
import ProtectedRoute from "../../components/auth/ProtectedRoute";
import { authService } from "./authService";

const alice = { id: "1", username: "alice", email: "alice@example.com" };
const bob = { id: "2", username: "bob", email: "bob@example.com" };
const users: Record<string, SessionUser> = { alice, bob };
const groupsOf: Record<string, { id: number; name: string }[]> = {
  [alice.id]: [{ id: 10, name: "Alice's flat" }],
  [bob.id]: [{ id: 20, name: "Bob's band" }],
};

/** Where tabs post, and what. Renaming the channel would cut off tabs still on an older build. */
const CHANNEL = "splitz-session";
const SIGNAL = "session-changed";

/** Whose session the browser's one cookie holds, which every tab sends; `null` when none. */
let cookieOwner: SessionUser | null;
let meRequests: number;
/** When set, the next `/users/me` waits for it before answering, like a slow request. */
let holdNextAnswer: Promise<void> | null;

function reply(config: InternalAxiosRequestConfig, status: number, data: unknown = "") {
  const response = { data, status, statusText: "", headers: {}, config };
  if (status >= 400) {
    throw new AxiosError("Request failed", "ERR_BAD_REQUEST", config, {}, response);
  }
  return response;
}

/** Stands in for user-service, answering for whoever owns the cookie when a request is sent. */
const userService: AxiosAdapter = async (config) => {
  switch (config.url) {
    case "/authenticate": {
      const { username, password } = JSON.parse(config.data);
      if (!users[username] || password !== "password123") return reply(config, 401);
      cookieOwner = users[username];
      return reply(config, 204);
    }
    case "/users/me": {
      meRequests++;
      const owner = cookieOwner;
      const hold = holdNextAnswer;
      holdNextAnswer = null;
      await hold;
      return owner ? reply(config, 200, owner) : reply(config, 401);
    }
    case "/logout":
      cookieOwner = null;
      return reply(config, 204);
    default:
      throw new Error(`No fake for ${config.url}`);
  }
};

/** Stands in for expense-service: the groups of whoever owns the cookie. */
const expenseService: AxiosAdapter = async (config) =>
  cookieOwner ? reply(config, 200, groupsOf[cookieOwner.id]) : reply(config, 401);

/** The query keys the cache holds, and how many mutation results it remembers. */
function cacheContents() {
  return {
    queries: queryClient.getQueryCache().getAll().map((query) => query.queryKey),
    mutations: queryClient.getMutationCache().getAll().length,
  };
}

const nothingCached = { queries: [], mutations: 0 };

const aliceCache = {
  queries: [queryKeys.groups(), queryKeys.simplificationPreference, queryKeys.friends(alice.id)],
  mutations: 0,
};

/** Lets pending promises and timers due now run, so work that was going to start has started. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Resolves the next time this tab writes its session, whatever it writes. */
const nextSessionWrite = () =>
  new Promise<void>((resolve) => {
    const unsubscribe = useAuthStore.subscribe(() => {
      unsubscribe();
      resolve();
    });
  });

const defaultAdapters = { user: userApi.defaults.adapter, expense: expenseApi.defaults.adapter };

/** Plays the other tab: the channel it posts on, and what it hears there. */
let otherTab: BroadcastChannel;
let heardByOtherTab: unknown[];

/** The other tab announces a change, and this resolves once the channel has delivered it. */
async function otherTabAnnounces() {
  const witness = new BroadcastChannel(CHANNEL);
  const delivered = new Promise((resolve) => witness.addEventListener("message", resolve));
  otherTab.postMessage(SIGNAL);
  await delivered;
  witness.close();
  await settle();
}

describe("the session across tabs", () => {
  beforeEach(() => {
    cookieOwner = alice;
    meRequests = 0;
    holdNextAnswer = null;
    userApi.defaults.adapter = userService;
    expenseApi.defaults.adapter = expenseService;

    useAuthStore.setState({ status: "unknown", user: null });
    queryClient.clear();
    useAuthStore.getState().setSession(alice);
    queryClient.setQueryData(queryKeys.groups(), groupsOf[alice.id]);
    queryClient.setQueryData(queryKeys.simplificationPreference, { optedOut: true });
    queryClient.setQueryData(queryKeys.friends(alice.id), [{ id: 3, username: "carol" }]);

    // Guards every test below: an empty cache must come from the session changing, not from here.
    expect(cacheContents()).toEqual(aliceCache);

    otherTab = new BroadcastChannel(CHANNEL);
    heardByOtherTab = [];
    otherTab.addEventListener("message", (event) => heardByOtherTab.push(event.data));
  });

  afterEach(() => {
    otherTab.close();
    userApi.defaults.adapter = defaultAdapters.user;
    expenseApi.defaults.adapter = defaultAdapters.expense;
    vi.restoreAllMocks();
  });

  describe("when another tab changes it", () => {
    it("takes the new user and drops the old one's cache when someone else signs in", async () => {
      cookieOwner = bob;

      await otherTabAnnounces();

      await vi.waitFor(() => expect(useAuthStore.getState().user).toEqual(bob));
      expect(cacheContents()).toEqual(nothingCached);
    });

    it("keeps the cache when the same user signed in again", async () => {
      const written = nextSessionWrite();

      await otherTabAnnounces();
      await written;

      expect(meRequests).toBe(1);
      expect(useAuthStore.getState().user).toEqual(alice);
      expect(cacheContents()).toEqual(aliceCache);
    });

    it("signs this tab out when the other tab logged out", async () => {
      cookieOwner = null;

      await otherTabAnnounces();

      await vi.waitFor(() => expect(useAuthStore.getState().status).toBe("anonymous"));
      expect(cacheContents()).toEqual(nothingCached);
    });

    it("asks again rather than trust an answer already on its way when the change came", async () => {
      // A check sent with Alice's cookie is still waiting for its answer when Bob signs in.
      let answer!: () => void;
      holdNextAnswer = new Promise((resolve) => (answer = resolve));
      const checkSentForAlice = authService.restoreSession();
      cookieOwner = bob;

      await otherTabAnnounces();
      answer();
      await checkSentForAlice;

      await vi.waitFor(() => expect(useAuthStore.getState().user).toEqual(bob));
      expect(meRequests).toBe(2);
      expect(cacheContents()).toEqual(nothingCached);
    });

    it("repaints the open page for the new user", async () => {
      // Like SettingsPage, this page reads only the cache, never the signed-in user, so a change
      // of user alone does not re-render it.
      const GroupNames = () => {
        const { data } = useQuery({
          queryKey: queryKeys.groups(),
          queryFn: async () => (await expenseApi.get<{ name: string }[]>("/groups")).data,
        });
        return <ul>{data?.map((group) => <li key={group.name}>{group.name}</li>)}</ul>;
      };
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/groups"]}>
            <Routes>
              <Route element={<ProtectedRoute />}>
                <Route path="/groups" element={<GroupNames />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      expect(await screen.findByText("Alice's flat")).toBeInTheDocument();
      cookieOwner = bob;

      await act(() => otherTabAnnounces());

      expect(await screen.findByText("Bob's band")).toBeInTheDocument();
      expect(screen.queryByText("Alice's flat")).not.toBeInTheDocument();
    });

    it("asks again when the page comes back from the back/forward cache", async () => {
      // A page held there could not hear the channel while someone else signed in.
      cookieOwner = bob;

      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

      await vi.waitFor(() => expect(useAuthStore.getState().user).toEqual(bob));
      expect(cacheContents()).toEqual(nothingCached);
    });

    it("does not ask again on an ordinary page load", async () => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
      await settle();

      expect(meRequests).toBe(0);
    });
  });

  describe("when this tab changes it", () => {
    it("tells the other tabs once it has signed in, without saying who", async () => {
      await authService.login("bob", "password123");

      await vi.waitFor(() => expect(heardByOtherTab).toHaveLength(1));
      await settle();
      expect(heardByOtherTab).toEqual([SIGNAL]);
      // The channel does not echo back to the tab that posted, so this tab asked only once.
      expect(meRequests).toBe(1);
      expect(useAuthStore.getState().user).toEqual(bob);
    });

    it("tells the other tabs once it has logged out", async () => {
      await authService.logout();

      await vi.waitFor(() => expect(heardByOtherTab).toHaveLength(1));
      await settle();
      expect(heardByOtherTab).toEqual([SIGNAL]);
    });

    it("tells no one when the server refuses the login", async () => {
      const post = vi.spyOn(BroadcastChannel.prototype, "postMessage");

      await expect(authService.login("bob", "wrong")).rejects.toBeInstanceOf(AxiosError);

      expect(post).not.toHaveBeenCalled();
    });

    it("tells no one when logout cannot reach the server, because the session is kept", async () => {
      userApi.defaults.adapter = async (config) => {
        throw new AxiosError("Network Error", "ERR_NETWORK", config);
      };
      const post = vi.spyOn(BroadcastChannel.prototype, "postMessage");

      await expect(authService.logout()).rejects.toThrow("Network Error");

      expect(post).not.toHaveBeenCalled();
    });
  });
});
