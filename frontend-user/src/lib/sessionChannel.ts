/**
 * Every tab of the browser sends the same auth cookie, but each keeps its own auth store and query
 * cache. A tab that changes the cookie says so on this channel, and the other tabs then ask the
 * server whose session it holds. Only that bare signal crosses between tabs, never a token or a
 * profile: a listener learns nothing from it except that it should ask.
 *
 * One instance both posts and listens. A channel does not hear its own messages, so a tab is not
 * told about its own login. Every browser the build targets has BroadcastChannel; anywhere else the
 * signal is simply not sent.
 */
const channel =
  typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("splitz-session");

/** Tells the other tabs that this one changed the cookie, by logging in or out. */
export const announceSessionChange = (): void => {
  channel?.postMessage("session-changed");
};

/**
 * Calls `recheck` when the session may have changed without this tab taking part: another tab
 * announced a change, or this page was restored from the back/forward cache, where it could have
 * missed one. Any message on the channel counts; what it says is never read.
 */
export const onSessionChangedElsewhere = (recheck: () => void): void => {
  channel?.addEventListener("message", () => recheck());
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      recheck();
    }
  });
};
