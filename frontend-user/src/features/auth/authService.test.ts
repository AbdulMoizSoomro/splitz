import { describe, it, expect, vi, beforeEach } from "vitest";
import api from "../../lib/axios";
import { useAuthStore } from "../../store/authStore";
import { authService } from "./authService";

vi.mock("../../lib/axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const me = { id: "1", username: "testuser", email: "test@example.com" };

describe("authService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ status: "unknown", user: null });
  });

  describe("login", () => {
    it("authenticates, then loads the current user into the session", async () => {
      vi.mocked(api.post).mockResolvedValueOnce({ status: 204, data: "" });
      vi.mocked(api.get).mockResolvedValueOnce({ data: me });

      await authService.login("testuser", "password123");

      expect(api.post).toHaveBeenCalledWith("/authenticate", {
        username: "testuser",
        password: "password123",
      });
      expect(api.get).toHaveBeenCalledWith("/users/me");
      expect(useAuthStore.getState().status).toBe("authenticated");
      expect(useAuthStore.getState().user).toEqual(me);
    });

    it("leaves the session alone when the credentials are rejected", async () => {
      vi.mocked(api.post).mockRejectedValueOnce({ response: { status: 401 } });

      await expect(authService.login("testuser", "wrong")).rejects.toBeDefined();

      expect(api.get).not.toHaveBeenCalled();
      expect(useAuthStore.getState().user).toBeNull();
    });
  });

  describe("restoreSession", () => {
    it("marks the session authenticated when the cookie is still valid", async () => {
      vi.mocked(api.get).mockResolvedValueOnce({ data: me });

      await authService.restoreSession();

      expect(api.get).toHaveBeenCalledWith("/users/me");
      expect(useAuthStore.getState().status).toBe("authenticated");
      expect(useAuthStore.getState().user).toEqual(me);
    });

    it("marks the session anonymous when the server rejects the cookie", async () => {
      vi.mocked(api.get).mockRejectedValueOnce({ response: { status: 401 } });

      await authService.restoreSession();

      expect(useAuthStore.getState().status).toBe("anonymous");
      expect(useAuthStore.getState().user).toBeNull();
    });

    it("asks the server only once when called again before it answers", async () => {
      vi.mocked(api.get).mockResolvedValueOnce({ data: me });

      await Promise.all([authService.restoreSession(), authService.restoreSession()]);

      expect(api.get).toHaveBeenCalledTimes(1);
    });
  });

  describe("logout", () => {
    it("asks the server to clear the cookie, then clears the session", async () => {
      useAuthStore.getState().setSession(me);
      vi.mocked(api.post).mockResolvedValueOnce({ status: 204, data: "" });

      await authService.logout();

      expect(api.post).toHaveBeenCalledWith("/logout");
      expect(useAuthStore.getState().status).toBe("anonymous");
      expect(useAuthStore.getState().user).toBeNull();
    });

    it("keeps the session when the server could not clear the cookie", async () => {
      // Script cannot delete an HttpOnly cookie, so pretending to be logged out would leave a
      // live session behind a login screen.
      useAuthStore.getState().setSession(me);
      vi.mocked(api.post).mockRejectedValueOnce(new Error("Network Error"));

      await expect(authService.logout()).rejects.toThrow("Network Error");

      expect(useAuthStore.getState().status).toBe("authenticated");
      expect(useAuthStore.getState().user).toEqual(me);
    });
  });
});
