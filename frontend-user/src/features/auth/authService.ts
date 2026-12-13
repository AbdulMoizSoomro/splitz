import api from "../../lib/axios";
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
    useAuthStore.getState().clearSession();
  },
};
