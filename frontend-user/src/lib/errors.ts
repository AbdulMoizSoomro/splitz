import axios from "axios";

/**
 * Why the server refused a request, in its own words, or `fallback` when it did not say. The text of
 * a 5xx is left out: it describes a fault in the server, not something the user can act on.
 */
export function refusalReason(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error) || (error.response?.status ?? 500) >= 500) return fallback;
  return error.response?.data?.detail || fallback;
}
