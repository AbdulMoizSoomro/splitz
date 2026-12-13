import { create } from "zustand";

export interface SessionUser {
  id: string;
  username: string;
  email: string;
}

/**
 * Whether the browser holds a session.
 *
 * The JWT lives in an HttpOnly cookie that no script can read, so this cannot be rebuilt from
 * storage. It is `unknown` until the server answers `/users/me` (see `authService`), and nothing
 * here is persisted.
 */
export type SessionStatus = "unknown" | "authenticated" | "anonymous";

interface AuthState {
  status: SessionStatus;
  user: SessionUser | null;
  setSession: (user: SessionUser) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  status: "unknown",
  user: null,
  setSession: (user) => set({ status: "authenticated", user }),
  clearSession: () => set({ status: "anonymous", user: null }),
}));

/**
 * Builds before #78 persisted the JWT to localStorage under this key. Delete it on load, so a token
 * left behind by an older build stops being readable by page scripts.
 */
const LEGACY_PERSISTED_AUTH_KEY = "splitz-auth";

try {
  localStorage.removeItem(LEGACY_PERSISTED_AUTH_KEY);
} catch {
  // Storage can be unavailable, for example when the browser blocks it; then there is nothing to remove.
}
