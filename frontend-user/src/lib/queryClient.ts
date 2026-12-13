import { QueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../store/authStore";

/** The app's one cache of server state; `main.tsx` provides it to every page. */
export const queryClient = new QueryClient();

/**
 * Everything cached was fetched for whoever was signed in at the time, and several keys do not name
 * that user (`groups`, `categories`, `userSearch`, `simplificationPreference`). So the cache is
 * dropped whenever the signed-in user changes: on logout, when a 401 ends the session, and when
 * someone signs in, which can happen over a live session because the back button still reaches the
 * login page. Otherwise the next user's pages would render the previous user's data until their own
 * requests answered.
 *
 * Comparing user ids rather than `status` catches that direct switch, and ignores the repeated
 * `clearSession()` calls made when several requests come back 401 together. `clear()` also cancels
 * fetches still in flight, so a late response is discarded instead of cached.
 */
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) {
    queryClient.clear();
  }
});
