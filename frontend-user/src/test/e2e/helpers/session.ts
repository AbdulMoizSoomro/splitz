import { expect, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The header the app sends on every request. A write that sends the session cookie and no bearer
 * token is refused without it (ADR 0005). A request context keeps the cookie of whoever last logged
 * in through it, so registering or logging in another user there needs the header too.
 */
export const AJAX_HEADERS = { "X-Requested-With": "XMLHttpRequest" };

/**
 * Logs in through the API and returns the JWT. The server puts it only in the HttpOnly session
 * cookie, but an API client can read that from Set-Cookie and send it as a bearer token, which is
 * the fallback the specs that seed through the API keep exercising.
 */
export async function authenticate(
  request: APIRequestContext,
  username: string,
  password: string,
): Promise<string> {
  const res = await request.post("/api/user/authenticate", {
    headers: AJAX_HEADERS,
    data: { username, password },
  });
  expect(res.ok(), `authenticate ${username}`).toBeTruthy();
  const sessionCookie = res
    .headersArray()
    .find(
      ({ name, value }) =>
        name.toLowerCase() === "set-cookie" && value.startsWith("splitz_token="),
    );
  expect(sessionCookie, `session cookie for ${username}`).toBeDefined();
  return sessionCookie!.value.split(";")[0].slice("splitz_token=".length);
}

/**
 * Waits until the login page is on screen, for a test that is about to fill it in.
 *
 * The address changes to /login just before the page does. The register page has a username and a
 * password field with the same ids, so typing as soon as the address matches can fill in the page
 * that is about to go away. Only the login page has a Login button.
 */
export async function waitForLoginPage(page: Page) {
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: /^login$/i })).toBeVisible();
}
