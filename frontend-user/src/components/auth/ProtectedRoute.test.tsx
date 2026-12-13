import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";
import { useAuthStore } from "../../store/authStore";
import { authService } from "../../features/auth/authService";

vi.mock("../../features/auth/authService", () => ({
  authService: { restoreSession: vi.fn().mockResolvedValue(undefined) },
}));

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/groups"]}>
      <Routes>
        <Route path="/login" element={<p>Login page</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/groups" element={<p>Groups page</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

describe("ProtectedRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
