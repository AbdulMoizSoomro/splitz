import { waitForGroupDetails } from "./helpers/navigation";
import { test, expect } from "@playwright/test";
import { waitForLoginPage } from "./helpers/session";

test.describe("Global Activity Dashboard Page", () => {
  let username: string;
  let email: string;
  let groupName: string;

  test.beforeEach(async ({ page }) => {
    page.on("console", (msg) => console.log("BROWSER:", msg.text()));
    page.on("pageerror", (err) => console.log("BROWSER ERROR:", err.message));

    const random = Math.random().toString(36).substring(7);
    username = `user_${random}`;
    email = `${username}@example.com`;
    groupName = `Group ${random}`;

    // Register & Login
    await page.goto("/register");
    await page.waitForLoadState("networkidle");

    await page.locator('#firstName').fill("Global");
    await page.locator('#lastName').fill("Tester");
    await page.locator('#username').fill(username);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill("password123");
    await page.getByRole("button", { name: /register/i }).click();

    await waitForLoginPage(page);

    await page.locator('#username').fill(username);
    await page.locator('#password').fill("password123");
    await page.getByRole("button", { name: /login/i }).click();

    await expect(page).toHaveURL(/\/$/, { timeout: 10000 });

    // Create a group
    await page.goto("/groups");
    await page.getByRole("button", { name: /create group/i }).click();
    const modal = page.getByRole("dialog");
    await modal.locator('#group-name').fill(groupName);
    await modal.getByRole("button", { name: /create/i }).click();
    await expect(modal).not.toBeVisible();
    await page.getByText(groupName).click();
    await waitForGroupDetails(page);
  });

  test("should render the activity list with full details, operational sidebar, and links back to the group", async ({ page }) => {
    // 1. Add an expense
    await page.getByRole("button", { name: /add expense/i }).first().click();
    const expenseModal = page.getByRole("dialog");
    await expenseModal.locator('#description').fill("Dinner");
    await expenseModal.locator('#amount').fill("60.00");
    await expenseModal.getByRole("button", { name: /add expense/i }).click();
    await expect(expenseModal).not.toBeVisible();

    // 2. Navigate to the Global Activity Page via Sidebar
    // Wait for the side menu button or navigate directly to /activity
    await page.goto("/activity");

    // 3. Verify that the Sidebar layout remains fully operational & visible
    await expect(page.locator('div[data-sidebar="sidebar"]')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Shared Activity")).toBeVisible();

    // 4. Verify that the activity entry shows amount, paid/owe details, and its day
    await expect(page.getByText(/you paid for "Dinner"/i)).toBeVisible();
    
    await expect(page.getByText(/you paid €60\.00/i)).toBeVisible();

    // An expense is recorded by day, so it sits under that day and shows no time.
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    await expect(page.getByText(/\d{1,2}:\d{2} [AP]M/)).toHaveCount(0);

    // 5. Verify the group link is visible, and clicking it takes you back to that group!
    const groupLink = page.getByRole("link", { name: groupName });
    await expect(groupLink).toBeVisible();
    await groupLink.click();

    // Verify redirected back to the group detail page
    await expect(page).toHaveURL(/\/groups\/\d+/);
    await expect(page.getByRole("heading", { name: groupName })).toBeVisible();
  });
});
