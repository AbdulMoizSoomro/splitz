import api from "../../lib/axios";
import { announceSessionChange, onSessionChangedElsewhere } from "../../lib/sessionChannel";
import { useAuthStore, type SessionUser } from "../../store/authStore";

let pendingRestore: Promise<void> | null = null;

/**
 * Session lifecycle against user-service. The JWT travels only in an HttpOnly cookie that the
 * browser stores and sends itself, so the app never handles the token: it learns whether a session
 * exists by asking the server.
 */
export const authService = {
  /** Logs in. The server answers with the auth cookie; the profile then fills the session. */
  login: async (username: string, password: string): Promise<void> => {
    await api.post("/authenticate", { username, password });
    // The cookie is this user's now, even if the profile request below fails.
    announceSessionChange();
    const response = await api.get<SessionUser>("/users/me");
    useAuthStore.getState().setSession(response.data);
  },

  /**
   * Asks the server whether the browser's cookie is a live session. Calls made while one is in
   * flight share it, so a double-mounted effect sends one request.
   */
  restoreSession: (): Promise<void> => {
    pendingRestore ??= api
      .get<SessionUser>("/users/me")
      .then((response) => useAuthStore.getState().setSession(response.data))
      .catch(() => useAuthStore.getState().clearSession())
      .finally(() => {
        pendingRestore = null;
      });
    return pendingRestore;
  },

  /**
   * Ends the session. Script cannot delete an HttpOnly cookie, so the server has to. If it cannot be
   * reached the session is kept and the error rethrown: showing a login screen over a live cookie
   * would only look like a logout.
   */
  logout: async (): Promise<void> => {
    await api.post("/logout");
    announceSessionChange();
    useAuthStore.getState().clearSession();
  },
};

/**
 * Another tab logged in or out, or this page may have missed that in the back/forward cache, so the
 * cookie this tab sends may now belong to someone else, or to no one. Asking `/users/me` again puts
 * its owner in the store; if that is a different user, `queryClient` drops the cache and
 * `ProtectedRoute` remounts the pages. A request already in flight may have carried the cookie from
 * before the change, so its answer is not reused: once it lands, the server is asked again.
 */
onSessionChangedElsewhere(() => {
  void (pendingRestore ?? Promise.resolve()).then(() => authService.restoreSession());
});
