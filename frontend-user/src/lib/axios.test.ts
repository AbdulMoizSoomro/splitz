import { describe, it, expect, beforeEach } from "vitest";
import { AxiosError } from "axios";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { userApi, expenseApi } from "./axios";
import { useAuthStore } from "../store/authStore";

/** An adapter that records the outgoing request and answers with the given status. */
function answerWith(status: number, seen: InternalAxiosRequestConfig[]): AxiosAdapter {
  return async (config) => {
    seen.push(config);
    const response = { data: {}, status, statusText: "", headers: {}, config };
    if (status >= 400) {
      throw new AxiosError("Request failed", "ERR_BAD_REQUEST", config, {}, response);
    }
    return response;
  };
}

describe.each([
  ["userApi", userApi],
  ["expenseApi", expenseApi],
])("%s", (_name, api) => {
  beforeEach(() => {
    useAuthStore.setState({
      status: "authenticated",
      user: { id: "1", username: "testuser", email: "test@example.com" },
    });
  });

  it("lets the browser send the auth cookie and marks requests as the app's own", async () => {
    const seen: InternalAxiosRequestConfig[] = [];

    await api.post("/groups", {}, { adapter: answerWith(200, seen) });

    expect(seen[0].withCredentials).toBe(true);
    expect(seen[0].headers["X-Requested-With"]).toBe("XMLHttpRequest");
  });

  it("never builds an Authorization header itself", async () => {
    const seen: InternalAxiosRequestConfig[] = [];

    await api.get("/users/me", { adapter: answerWith(200, seen) });

    expect(seen[0].headers.Authorization).toBeUndefined();
  });

  it("drops the local session when the server answers 401", async () => {
    await expect(api.get("/users/me", { adapter: answerWith(401, []) })).rejects.toBeInstanceOf(
      AxiosError,
    );

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("keeps the session for other errors", async () => {
    await expect(api.get("/groups", { adapter: answerWith(403, []) })).rejects.toBeInstanceOf(
      AxiosError,
    );

    expect(useAuthStore.getState().status).toBe("authenticated");
  });
});
