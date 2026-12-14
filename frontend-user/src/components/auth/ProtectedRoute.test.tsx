import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";
import { useAuthStore } from "../../store/authStore";
import { authService } from "../../features/auth/authService";

vi.mock("../../features/auth/authService", () => ({
  authService: { restoreSession: vi.fn().mockResolvedValue(undefined) },
}));

const renderAt = (page = <p>Groups page</p>) =>
  render(
    <MemoryRouter initialEntries={["/groups"]}>
      <Routes>
        <Route path="/login" element={<p>Login page</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/groups" element={page} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const alice = { id: "1", username: "alice", email: "alice@example.com" };
const bob = { id: "2", username: "bob", email: "bob@example.com" };

let mounts = 0;

/** Shows which mount of the page this is: the number changes only when it is mounted afresh. */
const CountsMounts = () => {
  const [mount] = useState(() => ++mounts);
  return <p>Mount {mount}</p>;
};

describe("ProtectedRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mounts = 0;
  });

  it("asks the server about the session and waits, rather than bouncing to login", () => {
    useAuthStore.setState({ status: "unknown", user: null });

    renderAt();

    expect(authService.restoreSession).toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Login page")).not.toBeInTheDocument();
    expect(screen.queryByText("Groups page")).not.toBeInTheDocument();
  });

  it("renders the page once the session is confirmed", () => {
    useAuthStore.setState({
      status: "authenticated",
      user: { id: "1", username: "testuser", email: "test@example.com" },
    });

    renderAt();

    expect(screen.getByText("Groups page")).toBeInTheDocument();
    expect(authService.restoreSession).not.toHaveBeenCalled();
  });

  it("redirects to login when there is no session", () => {
    useAuthStore.setState({ status: "anonymous", user: null });

    renderAt();

    expect(screen.getByText("Login page")).toBeInTheDocument();
    expect(authService.restoreSession).not.toHaveBeenCalled();
  });

  it("remounts the pages when a different user takes over the session", () => {
    // Another tab can sign someone else in while these pages are open, and a page keeps showing
    // what it last read even once the cache is cleared.
    useAuthStore.setState({ status: "authenticated", user: alice });
    renderAt(<CountsMounts />);
    expect(screen.getByText("Mount 1")).toBeInTheDocument();

    act(() => useAuthStore.getState().setSession(bob));

    expect(screen.getByText("Mount 2")).toBeInTheDocument();
  });

  it("keeps the pages mounted when the same user's session is confirmed again", () => {
    // A login in another tab makes this tab ask again. When the answer is the same user, a
    // half-filled form must survive.
    useAuthStore.setState({ status: "authenticated", user: alice });
    renderAt(<CountsMounts />);

    act(() => useAuthStore.getState().setSession({ ...alice }));

    expect(screen.getByText("Mount 1")).toBeInTheDocument();
  });
});
