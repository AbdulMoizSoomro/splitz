import { expect, type APIResponse } from "@playwright/test";
import {
  test,
  authorization,
  payments,
  type Scenario,
} from "./helpers/payment-recording";

interface SavedPayment {
  id: number;
  amount: number;
  type: "GROUP" | "DIRECT";
}

function paymentRequest({ payer, payee, groupA, groupB }: Scenario) {
  return {
    payerId: payer.id,
    payeeId: payee.id,
    amount: 120,
    allocations: [
      { groupId: groupA, amount: 50 },
      { groupId: groupB, amount: 50 },
      { groupId: null, amount: 20 },
    ],
  };
}

async function observe(saved: SavedPayment[], responses: APIResponse[]) {
  const summary = {
    paymentCount: saved.length,
    totalAmount: saved.reduce((total, payment) => total + payment.amount, 0),
    groupPayments: saved.filter((payment) => payment.type === "GROUP").length,
    directPayments: saved.filter((payment) => payment.type === "DIRECT").length,
  };
  await test.info().attach("saved-payments", {
    body: JSON.stringify({ statuses: responses.map((response) => response.status()), ...summary }),
    contentType: "application/json",
  });
  return summary;
}

const ONE_BATCH = {
  paymentCount: 3,
  totalAmount: 120,
  groupPayments: 2,
  directPayments: 1,
};

// Proposed contract: the authenticated caller supplies a stable Idempotency-Key for a Payment.
// Completed retries replay the original result; changed payloads conflict (409). An overlapping
// request may report 409 while the original is in progress, but must never create another batch.
// These are ordinary failing tests until duplicate protection is implemented; do not mark them
// as expected failures, since that would hide whether the required behavior is actually present.
test.describe("Payment retry and duplicate protection", () => {
  test("sending the same request twice with the same key saves one batch", async ({
    request,
    scenario,
  }) => {
    const headers = { ...authorization(scenario.payer), "Idempotency-Key": crypto.randomUUID() };
    const data = paymentRequest(scenario);
    const first = await request.post("/api/expense/payments", { headers, data });
    expect(first.status()).toBe(201);
    const replay = await request.post("/api/expense/payments", { headers, data });
    const saved: SavedPayment[] = await payments(request, scenario);
    expect(await observe(saved, [first, replay])).toEqual(ONE_BATCH);
    expect([200, 201]).toContain(replay.status());
    expect((await replay.json()).id).toBe((await first.json()).id);
  });

  test("a retry after the browser loses the committed response saves one batch", async ({
    page,
    request,
    scenario,
  }) => {
    const headers = { ...authorization(scenario.payer), "Idempotency-Key": crypto.randomUUID() };
    const data = paymentRequest(scenario);
    await page.goto("/login");
    let committedStatus: number | undefined;
    await page.route("**/api/expense/payments", async (route) => {
      // Forward to the real application, wait for the commit, then drop the browser's response.
      const response = await route.fetch();
      committedStatus = response.status();
      await route.abort("failed");
    });
    const browserReceivedResponse = await page.evaluate(async ({ headers, data }) => {
      try {
        await fetch("/api/expense/payments", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        return true;
      } catch {
        return false;
      }
    }, { headers, data });
    expect(browserReceivedResponse).toBe(false);
    expect(committedStatus).toBe(201);
    expect(await payments(request, scenario)).toHaveLength(3);
    await page.unroute("**/api/expense/payments");

    const retry = await request.post("/api/expense/payments", { headers, data });
    const saved: SavedPayment[] = await payments(request, scenario);
    expect(await observe(saved, [retry])).toEqual(ONE_BATCH);
    expect([200, 201]).toContain(retry.status());
  });

  test("two simultaneous requests with the same key save one batch", async ({
    request,
    scenario,
  }) => {
    const headers = { ...authorization(scenario.payer), "Idempotency-Key": crypto.randomUUID() };
    const data = paymentRequest(scenario);
    const responses = await Promise.all([
      request.post("/api/expense/payments", { headers, data }),
      request.post("/api/expense/payments", { headers, data }),
    ]);
    const saved: SavedPayment[] = await payments(request, scenario);
    expect(await observe(saved, responses)).toEqual(ONE_BATCH);
    expect(responses.map((response) => response.status())).toContain(201);
    for (const response of responses) {
      expect([200, 201, 409]).toContain(response.status());
    }
    // Once both requests finish, replay must succeed even if the overlapping request got 409.
    const replay = await request.post("/api/expense/payments", { headers, data });
    expect([200, 201]).toContain(replay.status());
    expect(await payments(request, scenario)).toHaveLength(3);
  });

  test("reusing a key with different amounts rejects the change and saves no extra Payments", async ({
    request,
    scenario,
  }) => {
    const headers = { ...authorization(scenario.payer), "Idempotency-Key": crypto.randomUUID() };
    const first = await request.post("/api/expense/payments", {
      headers,
      data: paymentRequest(scenario),
    });
    expect(first.status()).toBe(201);
    const changed = await request.post("/api/expense/payments", {
      headers,
      data: {
        ...paymentRequest(scenario),
        amount: 130,
        allocations: [
          { groupId: scenario.groupA, amount: 50 },
          { groupId: scenario.groupB, amount: 50 },
          { groupId: null, amount: 30 },
        ],
      },
    });
    const saved: SavedPayment[] = await payments(request, scenario);
    const summary = await observe(saved, [first, changed]);
    expect(changed.status()).toBe(409);
    expect(summary).toEqual(ONE_BATCH);
  });

  test("different keys allow two separate Payments with identical amounts", async ({
    request,
    scenario,
  }) => {
    const data = paymentRequest(scenario);
    const responses: APIResponse[] = [];
    for (const key of [crypto.randomUUID(), crypto.randomUUID()]) {
      const response = await request.post("/api/expense/payments", {
        headers: { ...authorization(scenario.payer), "Idempotency-Key": key },
        data,
      });
      expect(response.status()).toBe(201);
      responses.push(response);
    }
    const saved: SavedPayment[] = await payments(request, scenario);
    expect(await observe(saved, responses)).toEqual({
      paymentCount: 6,
      totalAmount: 240,
      groupPayments: 4,
      directPayments: 2,
    });
    expect(new Set(saved.map((payment) => payment.id)).size).toBe(6);
  });
});
