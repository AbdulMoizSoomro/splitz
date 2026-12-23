import { test, expect } from "@playwright/test";
import { waitForLoginPage } from "./helpers/session";

test.describe("Stale Token Handling", () => {
  test("should redirect to login when the session cookie holds an invalid token", async ({
    page,
  }) => {
    const timestamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const username = `stale_user_${timestamp}`;
    const email = `stale_${timestamp}@example.com`;
    const password = "Password123!";

    // 1. Register and Login to get a valid session
    await page.goto("/register");
    await page.locator('#firstName').fill("Stale");
    await page.locator('#lastName').fill("User");
    await page.locator('#username').fill(username);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole("button", { name: /register/i }).click();

    await waitForLoginPage(page);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.getByRole("button", { name: /login/i }).click();

    await expect(page).toHaveURL(/\/$/, { timeout: 20000 });
    await expect(
      page.getByText(new RegExp(`Hi, ${username}`, "i")),
    ).toBeVisible({ timeout: 20000 });

    // 2. Replace the session cookie with a token the server cannot verify. The cookie is HttpOnly,
    // so page script cannot reach it; the browser context can, keeping every other attribute.
    const sessionCookie = (await page.context().cookies()).find(
      (cookie) => cookie.name === "splitz_token",
    );
    expect(sessionCookie, "login should set the session cookie").toBeDefined();
    await page
      .context()
      .addCookies([{ ...sessionCookie!, value: "invalid-stale-token" }]);

    // 3. Reloading makes the app ask the server whether the session is still valid
    await page.reload();

    // 4. The server rejects the cookie with 401, the app drops its session state, and
    // ProtectedRoute sends the user to the login page
    await expect(page).toHaveURL(/\/login/);

    // 5. Nothing the page can read holds a token
    const scriptReadable = await page.evaluate(() =>
      [document.cookie, ...Object.values(localStorage), ...Object.values(sessionStorage)].join("\n"),
    );
    expect(scriptReadable).not.toContain("invalid-stale-token");
    expect(scriptReadable).not.toContain(sessionCookie!.value);
  });
});
