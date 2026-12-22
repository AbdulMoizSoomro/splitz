import { describe, it, expect, beforeEach, vi } from "vitest";
import { useAuthStore } from "./authStore";

const user = { id: "1", username: "testuser", email: "test@example.com" };

describe("authStore", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({ status: "unknown", user: null });
  });

  it("starts out not knowing whether a session exists", () => {
    expect(useAuthStore.getState().status).toBe("unknown");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("records an established session", () => {
    useAuthStore.getState().setSession(user);

    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(useAuthStore.getState().user).toEqual(user);
  });

  it("clears the session back to anonymous", () => {
    useAuthStore.getState().setSession(user);
    useAuthStore.getState().clearSession();

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("keeps the session out of every script-readable storage", () => {
    useAuthStore.getState().setSession(user);

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(Object.keys(useAuthStore.getState())).not.toContain("token");
  });

  it("deletes the token that older builds persisted to localStorage", async () => {
    localStorage.setItem(
      "splitz-auth",
      JSON.stringify({ state: { token: "leftover-jwt", user }, version: 0 }),
    );
    localStorage.setItem("vite-ui-theme", "dark");

    vi.resetModules();
    await import("./authStore");

    expect(localStorage.getItem("splitz-auth")).toBeNull();
    expect(localStorage.getItem("vite-ui-theme")).toBe("dark");
  });
});
