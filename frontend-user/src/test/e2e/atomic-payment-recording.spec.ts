import { expect, type Page, type APIRequestContext } from "@playwright/test";
import { test, authorization, payments, type Account, type Scenario } from "./helpers/payment-recording";

const PASSWORD = "Password123!";

async function login(page: Page, account: Account) {
  await page.goto("/login");
  await page.locator("#username").fill(account.username);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: /login/i }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** The payee pays for an outing in each shared Group, so the payer owes them in both. */
async function seedSharedDebts(request: APIRequestContext, scenario: Scenario) {
  const { payer, payee, groupA, groupB } = scenario;
  for (const groupId of [groupA, groupB]) {
    const response = await request.post(`/api/expense/groups/${groupId}/expenses`, {
      headers: authorization(payee),
      data: {
        description: "Shared outing",
        amount: 100,
        currency: "USD",
        paidBy: payee.id,
        splitType: "EQUAL",
        splits: [{ userId: payer.id }, { userId: payee.id }],
      },
    });
    expect(response.status()).toBe(201);
  }
}

test.describe("Atomic Payment recording", () => {
  // Call the real HTTP endpoints for invalid requests: browser validation must not hide a leak.
  test("a later membership failure leaves no earlier Group or DIRECT Payment", async ({
    request,
    scenario,
  }) => {
    const { payer, payee, groupA, payerOnlyGroup } = scenario;
    expect(await payments(request, scenario)).toEqual([]);
    const response = await request.post("/api/expense/settlements", {
      headers: authorization(payer),
      data: {
        payerId: payer.id,
        payeeId: payee.id,
        amount: 50,
        allocations: [
          { groupId: groupA, amount: 25 },
          { groupId: null, amount: 5 },
          { groupId: payerOnlyGroup, amount: 20 },
        ],
      },
    });
    expect(response.status()).toBe(403);
    expect((await response.json()).detail).toMatch(/member/i);
    expect(await payments(request, scenario)).toEqual([]);
  });

  test("mismatched totals are rejected without recording Payments through either alias", async ({
    request,
    scenario,
  }) => {
    const { payer, payee, groupA } = scenario;
    for (const path of ["/settlements", "/payments"]) {
      const response = await request.post(`/api/expense${path}`, {
        headers: authorization(payer),
        data: {
          payerId: payer.id,
          payeeId: payee.id,
          amount: 50,
          allocations: [
            { groupId: groupA, amount: 30 },
            { groupId: null, amount: 10 },
          ],
        },
      });
      expect(response.status()).toBe(400);
      expect((await response.json()).detail).toMatch(/sum/i);
      expect(await payments(request, scenario)).toEqual([]);
    }
  });

  test("single-Payment endpoints reject allocations and conflicting Group scope", async ({
    request,
    scenario,
  }) => {
    const { payer, payee, groupA, groupB } = scenario;
    const parties = { payerId: payer.id, payeeId: payee.id, amount: 50 };
    const allocations = [
      { groupId: groupA, amount: 30 },
      { groupId: null, amount: 20 },
    ];
    for (const { path, data } of [
      { path: "/payments/direct", data: { ...parties, allocations } },
      { path: "/payments/direct", data: { ...parties, groupId: groupA } },
      { path: `/groups/${groupA}/payments`, data: { ...parties, allocations } },
      { path: `/groups/${groupA}/payments`, data: { ...parties, groupId: groupB } },
    ]) {
      const response = await request.post(`/api/expense${path}`, {
        headers: authorization(payer),
        data,
      });
      expect(response.status(), path).toBe(400);
      expect(await payments(request, scenario)).toEqual([]);
    }
  });

  test("a browser Payment records two Group allocations and a DIRECT remainder", async ({
    page,
    request,
    scenario,
  }) => {
    const { payer, payee, groupA, groupB } = scenario;
    await seedSharedDebts(request, scenario);
    await login(page, payer);
    await page.goto(`/friends/${payee.id}`);
    await expect(page.getByText("-100.00", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /settle debt/i }).click();
    const modal = page.getByRole("dialog");
    await modal.getByRole("spinbutton").first().fill("120.00");
    const recorded = page.waitForResponse(
      (response) => response.url().endsWith("/settlements") && response.request().method() === "POST",
    );
    await modal.getByRole("button", { name: /save settlement/i }).click();
    expect((await recorded).status()).toBe(201);
    await expect(modal).toBeHidden();

    expect(await payments(request, scenario)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "GROUP", groupId: groupA, amount: 50, status: "MARKED_PAID" }),
      expect.objectContaining({ type: "GROUP", groupId: groupB, amount: 50, status: "MARKED_PAID" }),
      expect.objectContaining({ type: "DIRECT", groupId: null, amount: 20, status: "MARKED_PAID" }),
    ]));
    expect(await payments(request, scenario)).toHaveLength(3);
    // Reload proves the visible result is persisted, rather than only a local cache update.
    await page.reload();
    await expect(page.getByText("+20.00", { exact: true })).toBeVisible();
    await expect(page.getByText(`You paid ${payee.username}`, { exact: true })).toHaveCount(3);

    await login(page, payee);
    await page.goto(`/friends/${payer.id}`);
    const confirmations = page.getByRole("button", { name: /confirm receipt/i });
    await expect(confirmations).toHaveCount(3);
    for (let remaining = 3; remaining > 0; remaining--) {
      await confirmations.first().click();
      await expect(confirmations).toHaveCount(remaining - 1);
    }
    await page.reload();
    await expect(page.getByText("-20.00", { exact: true })).toBeVisible();
    const completed = await payments(request, scenario);
    expect(completed).toHaveLength(3);
    expect(completed).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "GROUP", groupId: groupA, amount: 50, status: "COMPLETED" }),
      expect.objectContaining({ type: "GROUP", groupId: groupB, amount: 50, status: "COMPLETED" }),
      expect.objectContaining({ type: "DIRECT", groupId: null, amount: 20, status: "COMPLETED" }),
    ]));
  });

  test("the payment form reuses its key after losing the committed response", async ({ page, request, scenario }) => {
    const { payer, payee } = scenario;
    await seedSharedDebts(request, scenario);
    await login(page, payer);
    await page.goto(`/friends/${payee.id}`);
    await expect(page.getByText("-100.00", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /settle debt/i }).click();
    const modal = page.getByRole("dialog");
    await modal.getByRole("spinbutton").first().fill("120.00");

    const keys: string[] = [];
    await page.route("**/api/expense/settlements", async route => {
      keys.push(route.request().headers()["idempotency-key"]);
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort("failed");
    });
    await modal.getByRole("button", { name: /save settlement/i }).click();
    await expect(page.getByText("Failed to record settlement", { exact: true })).toBeVisible();
    expect(await payments(request, scenario)).toHaveLength(3);
    await page.unroute("**/api/expense/settlements");
    const retried = page.waitForRequest(req => req.url().endsWith("/settlements") && req.method() === "POST");
    await modal.getByRole("button", { name: /save settlement/i }).click();
    const retry = await retried;
    expect(keys[0]).toBeTruthy();
    expect(retry.headers()["idempotency-key"]).toBe(keys[0]);
    await expect(modal).toBeHidden();
    expect(await payments(request, scenario)).toHaveLength(3);
    await page.reload();
    await expect(page.getByText("+20.00", { exact: true })).toBeVisible();
  });
});
