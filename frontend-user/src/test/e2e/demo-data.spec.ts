import { expect, test } from "@playwright/test";
import { openGroupDetails } from "./helpers/navigation";

test("Compose demo accounts can log in, share multiple groups, and show a Temp Friend", async ({ browser }) => {
  for (const index of [1, 2, 3]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto("/login");
      await page.locator("#username").fill(`yourusername${index}`);
      await page.locator("#password").fill("Password123!");
      await page.getByRole("button", { name: /login/i }).click();
      await expect(page).toHaveURL(/\/$/);
      await page.goto("/groups");
      for (const name of ["Splitz Demo", "Weekend Trip", "Settled Picnic"]) {
        await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
      }
      await openGroupDetails(page, "Splitz Demo");
      for (const description of [
        "Dinner (equal)", "Groceries (exact)", "Taxi (percentage)",
        "Movie tickets (shares)", "Utilities (adjustment)", "Coffee (rounding)",
      ]) {
        await expect(page.getByText(description, { exact: true })).toBeVisible();
      }
      if (index === 1) {
        await page.goto("/groups");
        await openGroupDetails(page, "Weekend Trip");
        await page.getByRole("tab", { name: /balances/i }).click();
        await expect(page.getByText("Debt simplification is disabled for this group by governance.")).toBeVisible();
        await expect(page.getByText("To yourusername3", { exact: true })).toBeVisible();
        await page.goto("/groups");
        await openGroupDetails(page, "Settled Picnic");
        await page.getByRole("tab", { name: /balances/i }).click();
        const plan = page.getByTestId("simplification-plan-card");
        await expect(plan).toBeVisible();
        await expect(plan.getByText(/all balances are settled/i)).toBeVisible();
        await expect(page.getByText("No outstanding debts in this group.", { exact: true })).toBeVisible();
        await page.goto("/friends");
        await expect(page.getByText("@yourusername2", { exact: true })).toBeVisible();
        await expect(page.getByText("@yourusername3", { exact: true })).toBeVisible();
        await expect(page.getByText("Temporary Friends", { exact: true })).toHaveCount(1);
      }
    } finally {
      await context.close();
    }
  }
});
