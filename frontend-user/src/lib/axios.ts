import axios, { isAxiosError } from "axios";
import type { AxiosInstance } from "axios";
import { useAuthStore } from "../store/authStore";

const createApi = (baseURL: string): AxiosInstance => {
  const instance = axios.create({
    baseURL,
    // The JWT is in an HttpOnly cookie that the browser attaches itself. This lets it do so for
    // cross-origin service URLs too; same-origin requests send it regardless.
    withCredentials: true,
    headers: {
      "Content-Type": "application/json",
      // The services refuse a cookie-authenticated write without this header. A cross-site form
      // cannot send it, so it shows the request came from this app's own scripts (ADR 0005).
      "X-Requested-With": "XMLHttpRequest",
    },
  });

  instance.interceptors.response.use(
    (response) => response,
    (error) => {
      if (error.response?.status === 401) {
        // The session is gone or never existed. Only local state is cleared: a mistyped password
        // on the login form lands here too, and has nothing to log out of.
        useAuthStore.getState().clearSession();
      }
      return Promise.reject(error);
    },
  );

  return instance;
};

export const userApi = createApi(
  import.meta.env.VITE_USER_SERVICE_URL || "http://localhost:8080",
);
export const expenseApi = createApi(
  import.meta.env.VITE_EXPENSE_SERVICE_URL || "http://localhost:8081",
);

export { isAxiosError };
export default userApi;
