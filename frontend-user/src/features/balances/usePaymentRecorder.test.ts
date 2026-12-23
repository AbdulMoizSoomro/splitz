import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { settlementService, type Settlement } from "./settlementService";
import { usePaymentRecorder } from "./usePaymentRecorder";

const request = { payerId: 1, payeeId: 2, amount: 50 };
const response: Settlement = {
  ...request, id: 7, status: "MARKED_PAID", createdAt: "2026-10-09", updatedAt: "2026-10-09",
};
afterEach(() => vi.restoreAllMocks());

describe("Payment form retries", () => {
  it("keeps a failed request key through rerenders and resets it after success", async () => {
    const create = vi.spyOn(settlementService, "createSettlement")
      .mockRejectedValueOnce(new Error("Response lost"))
      .mockResolvedValue(response);
    const { result, rerender } = renderHook(usePaymentRecorder);
    await expect(result.current.createSettlement(request)).rejects.toThrow("Response lost");
    rerender();
    expect(await result.current.createSettlement({ ...request })).toEqual(response);
    await result.current.createSettlement({ ...request });
    const keys = create.mock.calls.map(call => call[1]);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("uses separate keys for changed details and retains earlier failed attempts", async () => {
    const create = vi.spyOn(settlementService, "createSettlement").mockRejectedValue(new Error("Offline"));
    const { result } = renderHook(usePaymentRecorder);
    for (const data of [request, { ...request, amount: 60 }, request]) {
      await expect(result.current.createSettlement(data)).rejects.toThrow("Offline");
    }
    const keys = create.mock.calls.map(call => call[1]);
    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
  });
  it("retries the original allocation when background balances change", async () => {
    const create = vi.spyOn(settlementService, "createSettlement")
      .mockRejectedValueOnce(new Error("Response lost"))
      .mockResolvedValue(response);
    const { result } = renderHook(usePaymentRecorder);
    const original = { ...request, allocations: [{ groupId: 3, amount: 50 }] };
    await expect(result.current.createSettlement(original, "form inputs")).rejects.toThrow();
    await result.current.createSettlement({ ...request, allocations: [{ groupId: null, amount: 50 }] }, "form inputs");
    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  });

});
