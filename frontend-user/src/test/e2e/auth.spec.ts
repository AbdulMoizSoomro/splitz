import { test, expect } from "@playwright/test";
import { waitForLoginPage } from "./helpers/session";

test.describe("Authentication Flow", () => {
  test("should allow a user to register and then login", async ({ page }) => {
    const timestamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    page.on("console", (msg) => console.log("BROWSER:", msg.text()));
    const username = `user_${timestamp}`;
    const email = `user_${timestamp}@example.com`;
    const password = "Password123!";

    // 1. Go to Register page
    await page.goto("/register");
    await expect(page).toHaveTitle(/Splitz/);

    // 2. Fill registration form
    await page.locator('#firstName').fill("Test");
    await page.locator('#lastName').fill("User");
    await page.locator('#username').fill(username);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole("button", { name: /register/i }).click();

    // 3. Should be redirected to login
    await waitForLoginPage(page);

    // 4. Fill login form
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.getByRole("button", { name: /login/i }).click();

    // 5. Should be redirected to dashboard
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByText(new RegExp(`Hi, ${username}`, "i")),
    ).toBeVisible();

    // 6. Logout
    await page.getByRole("button", { name: /logout/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("should hold the JWT only in an HttpOnly cookie and end the session on logout", async ({
    page,
  }) => {
    const timestamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const username = `cookie_${timestamp}`;
    const password = "Password123!";

    await page.goto("/register");
    await page.locator("#firstName").fill("Cookie");
    await page.locator("#lastName").fill("User");
    await page.locator("#username").fill(username);
    await page.locator("#email").fill(`cookie_${timestamp}@example.com`);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: /register/i }).click();
    await waitForLoginPage(page);

    // Login answers with the cookie and an empty body: no token for the page to keep.
    const loginResponse = page.waitForResponse(
      (res) => res.url().endsWith("/api/user/authenticate") && res.request().method() === "POST",
    );
    await page.locator("#username").fill(username);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: /login/i }).click();
    const login = await loginResponse;
    expect(login.status()).toBe(204);
    expect(await login.text()).toBe("");

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(new RegExp(`Hi, ${username}`, "i"))).toBeVisible();

    // The cookie carries the hardened attributes, and page script cannot read the token anywhere.
    const sessionCookie = (await page.context().cookies()).find((c) => c.name === "splitz_token");
    expect(sessionCookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      path: "/",
    });
    const scriptReadable = await page.evaluate(() =>
      [document.cookie, ...Object.values(localStorage), ...Object.values(sessionStorage)].join("\n"),
    );
    expect(scriptReadable).not.toContain(sessionCookie!.value);

    // A protected endpoint accepts the session. page.request shares the browser's cookies.
    const me = await page.request.get("/api/user/users/me");
    expect(me.status()).toBe(200);
    expect((await me.json()).username).toBe(username);

    // Logout goes through the server, which clears the cookie the page itself could not.
    await page.getByRole("button", { name: /logout/i }).click();
    await expect(page).toHaveURL(/\/login/);
    expect((await page.context().cookies()).some((c) => c.name === "splitz_token")).toBe(false);

    // Both services now reject the browser.
    expect((await page.request.get("/api/user/users/me")).status()).toBe(401);
    expect((await page.request.get("/api/expense/groups")).status()).toBe(401);

    // And a reload stays logged out.
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
  });

  test("should reject wrong credentials with 401 and no session cookie", async ({ page }) => {
    const loginResponse = page.waitForResponse(
      (res) => res.url().endsWith("/api/user/authenticate") && res.request().method() === "POST",
    );
    await page.goto("/login");
    await page.locator("#username").fill(`nobody_${Date.now()}`);
    await page.locator("#password").fill("WrongPassword1!");
    await page.getByRole("button", { name: /login/i }).click();

    const login = await loginResponse;
    expect(login.status()).toBe(401);
    expect(await login.headerValue("set-cookie")).toBeNull();
    await expect(page.getByText(/failed to login/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("should toggle password visibility on login page", async ({ page }) => {
    await page.goto("/login");

    const passwordInput = page.locator('#password');
    const toggleButton = page.getByRole("button", { name: /toggle visibility/i });

    // Initial state: password hidden
    await expect(passwordInput).toHaveAttribute("type", "password");

    // Click to show
    await toggleButton.click();
    await expect(passwordInput).toHaveAttribute("type", "text");

    // Click to hide
    await toggleButton.click();
    await expect(passwordInput).toHaveAttribute("type", "password");
  });
});
