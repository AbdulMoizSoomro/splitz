import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, type AxiosAdapter } from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expenseApi, userApi } from "../../lib/axios";
import { queryClient } from "../../lib/queryClient";
import { useAuthStore } from "../../store/authStore";
import Login from "../auth/Login";
import Register from "../auth/Register";
import JoinGroupPage from "./JoinGroupPage";

const ben = { id: "2", username: "ben", email: "ben@example.com" };

/** The server: whether the browser holds Ben's session, and how it answers for the link. */
let signedIn: boolean;
let link: { status: number; invitedBy: string | null; joined: boolean };
let requests: string[];

const server: AxiosAdapter = async (config) => {
  const call = `${config.method?.toUpperCase()} ${config.url}`;
  requests.push(call);
  const reply = (status: number, data: unknown = "") => {
    const response = { status, data, statusText: "", headers: {}, config };
    if (status >= 400) throw new AxiosError("failed", undefined, config, {}, response);
    return response;
  };
  switch (call) {
    case "GET /users/me":
      return signedIn ? reply(200, ben) : reply(401);
    case "POST /users":
      return reply(201);
    case "POST /authenticate":
      signedIn = true;
      return reply(204);
    case "GET /invites/secret":
      return reply(link.status, {
        groupName: "Flat 12",
        invitedBy: link.invitedBy,
        joinedGroupId: link.joined ? 7 : null,
      });
    case "POST /invites/secret/accept":
      return signedIn ? reply(link.status, { id: 7, name: "Flat 12" }) : reply(401);
    default:
      throw new Error(`No fake for ${call}`);
  }
};
const defaults = { user: userApi.defaults.adapter, expense: expenseApi.defaults.adapter };

const openLink = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/join/secret"]}>
        <Routes>
          <Route path="/join/:token" element={<JoinGroupPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/groups/7" element={<p>Inside Flat 12</p>} />
          <Route path="/" element={<p>Dashboard</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const follow = async (name: string) => fireEvent.click(await screen.findByRole("link", { name }));

describe("JoinGroupPage", () => {
  beforeEach(() => {
    signedIn = false;
    link = { status: 200, invitedBy: "Maya Lindqvist", joined: false };
    requests = [];
    userApi.defaults.adapter = server;
    expenseApi.defaults.adapter = server;
    useAuthStore.setState({ status: "unknown", user: null });
    queryClient.clear();
  });
  afterEach(() => {
    userApi.defaults.adapter = defaults.user;
    expenseApi.defaults.adapter = defaults.expense;
  });

  it("tells a signed-out visitor who invited them and to what", async () => {
    openLink();
    expect(await screen.findByRole("heading", { name: "Join Flat 12" })).toBeInTheDocument();
    expect(screen.getByText(/^Maya Lindqvist invited you/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join group" })).not.toBeInTheDocument();
  });

  it("does without the inviter's name when it is unknown", async () => {
    link.invitedBy = null;
    openLink();
    expect(await screen.findByText(/^You are invited to share/)).toBeInTheDocument();
  });

  it("comes back after registering and logging in, and lands in the group", async () => {
    openLink();
    await follow("Create an account");
    type("First name", "Ben");
    type("Username", "ben");
    type("Email", "ben@example.com");
    type("Password", "password123");
    await press("Register");
    await screen.findByText(/your account is ready/i);
    expect(screen.getByLabelText("Username")).toHaveValue("ben");
    type("Password", "password123");
    await press("Login");

    expect(await screen.findByText("@ben")).toBeInTheDocument();
    expect(requests).not.toContain("POST /invites/secret/accept");
    await press("Join group");
    expect(await screen.findByText("Inside Flat 12")).toBeInTheDocument();
  });

  it("remembers the invite when switching between login and register", async () => {
    openLink();
    await follow("I have an account");
    await follow("Register here");
    await follow("Login here");
    type("Username", "ben");
    type("Password", "password123");
    await press("Login");
    expect(await screen.findByRole("button", { name: "Join group" })).toBeInTheDocument();
  });

  it("never joins just because a signed-in person opened the link", async () => {
    signedIn = true;
    openLink();
    expect(await screen.findByRole("button", { name: "Join group" })).toBeInTheDocument();
    expect(requests).toEqual(["GET /users/me", "GET /invites/secret"]);
  });

  it("sends someone who is in the group already straight to it", async () => {
    signedIn = true;
    link.joined = true;
    openLink();
    expect(await screen.findByText("Inside Flat 12")).toBeInTheDocument();
  });

  it.each([
    [404, "This invite link isn't valid"],
    [410, "This invite link no longer works"],
  ])("explains a link answered with %i", async (status, title) => {
    link.status = status;
    openLink();
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(requests.filter((r) => r === "GET /invites/secret")).toHaveLength(1);
  });

  it("says so when the link stops working before the click on Join", async () => {
    signedIn = true;
    openLink();
    await screen.findByRole("button", { name: "Join group" });
    link.status = 410;
    await press("Join group");
    expect(
      await screen.findByRole("heading", { name: "This invite link no longer works" }),
    ).toBeInTheDocument();
  });

  it("lets the visitor try again when the server is unavailable for a moment", async () => {
    signedIn = true;
    openLink();
    await screen.findByRole("button", { name: "Join group" });
    link.status = 503;
    await press("Join group");
    await waitFor(() => expect(requests).toContain("POST /invites/secret/accept"));
    // Still the invitation, not "this link isn't valid": the button is the way to try again.
    const retry = await screen.findByRole("button", { name: "Join group" });
    await waitFor(() => expect(retry).toBeEnabled());
    expect(screen.getByRole("heading", { name: "Join Flat 12" })).toBeInTheDocument();
    link.status = 200;
    fireEvent.click(retry);
    expect(await screen.findByText("Inside Flat 12")).toBeInTheDocument();
  });

  it("asks to sign in again when the session ended before the click on Join", async () => {
    signedIn = true;
    openLink();
    await screen.findByRole("button", { name: "Join group" });
    signedIn = false;
    await press("Join group");
    expect(await screen.findByRole("link", { name: "I have an account" })).toBeInTheDocument();
    await waitFor(() => expect(useAuthStore.getState().status).toBe("anonymous"));
  });
});
