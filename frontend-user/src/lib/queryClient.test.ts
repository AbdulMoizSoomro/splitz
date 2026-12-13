import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { AxiosError } from "axios";
import type { AxiosAdapter } from "axios";
import { MutationObserver } from "@tanstack/react-query";
import { queryClient } from "./queryClient";
import { queryKeys } from "./queryKeys";
import { userApi, expenseApi } from "./axios";
import { authService } from "../features/auth/authService";
import { useAuthStore } from "../store/authStore";

const alice = { id: "1", username: "alice", email: "alice@example.com" };
const bob = { id: "2", username: "bob", email: "bob@example.com" };

/** Stands in for the server: answers every request with this status and body. */
function answerWith(status: number, data: unknown = ""): AxiosAdapter {
  return async (config) => {
    const response = { data, status, statusText: "", headers: {}, config };
    if (status >= 400) {
      throw new AxiosError("Request failed", "ERR_BAD_REQUEST", config, {}, response);
    }
    return response;
  };
}

/** The query keys the cache holds, and how many mutation results it remembers. */
function cacheContents() {
  return {
    queries: queryClient.getQueryCache().getAll().map((query) => query.queryKey),
    mutations: queryClient.getMutationCache().getAll().length,
  };
}

const nothingCached = { queries: [], mutations: 0 };

/** What Alice's pages leave behind, including keys that do not name her. */
const aliceCache = {
  queries: [queryKeys.groups(), queryKeys.simplificationPreference, queryKeys.friends(alice.id)],
  mutations: 1,
};

const defaultUserAdapter = userApi.defaults.adapter;

describe("queryClient", () => {
  beforeEach(async () => {
    useAuthStore.setState({ status: "unknown", user: null });
    queryClient.clear();

    useAuthStore.getState().setSession(alice);
    queryClient.setQueryData(queryKeys.groups(), [{ id: 10, name: "Alice's flat" }]);
    queryClient.setQueryData(queryKeys.simplificationPreference, { optedOut: true });
    queryClient.setQueryData(queryKeys.friends(alice.id), [{ id: 3, username: "carol" }]);
    await new MutationObserver(queryClient, {
      mutationFn: async (description: string) => ({ id: 99, description }),
    }).mutate("Alice's rent");

    // Guards every test below: an empty cache must come from the session ending, not from here.
    expect(cacheContents()).toEqual(aliceCache);
  });

  afterEach(() => {
    userApi.defaults.adapter = defaultUserAdapter;
  });

  it("drops all cached server state when the user logs out", async () => {
    userApi.defaults.adapter = answerWith(204);

    await authService.logout();

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(cacheContents()).toEqual(nothingCached);
  });

  it("keeps the cache when logout cannot reach the server, because the session is kept too", async () => {
    userApi.defaults.adapter = async (config) => {
      throw new AxiosError("Network Error", "ERR_NETWORK", config);
    };

    await expect(authService.logout()).rejects.toThrow("Network Error");

    expect(useAuthStore.getState().user).toEqual(alice);
    expect(cacheContents()).toEqual(aliceCache);
  });

  it.each([
    ["user-service", userApi],
    ["expense-service", expenseApi],
  ])("drops all cached server state when %s answers 401", async (_service, api) => {
    await expect(api.get("/groups", { adapter: answerWith(401) })).rejects.toBeInstanceOf(
      AxiosError,
    );

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(cacheContents()).toEqual(nothingCached);
  });

  it("keeps the cache for an error that leaves the session alone", async () => {
    await expect(expenseApi.get("/groups/10", { adapter: answerWith(403) })).rejects.toBeInstanceOf(
      AxiosError,
    );

    expect(cacheContents()).toEqual(aliceCache);
  });

  it("drops the cache when another user signs in over a live session", async () => {
    // The back button still reaches the login page while signed in, so no logout comes first.
    userApi.defaults.adapter = async (config) =>
      config.url === "/users/me" ? answerWith(200, bob)(config) : answerWith(204)(config);

    await authService.login("bob", "password123");

    expect(useAuthStore.getState().user).toEqual(bob);
    expect(cacheContents()).toEqual(nothingCached);
  });

  it("keeps the cache when the same user's session is recorded again", () => {
    useAuthStore.getState().setSession({ ...alice });

    expect(cacheContents()).toEqual(aliceCache);
  });
});
