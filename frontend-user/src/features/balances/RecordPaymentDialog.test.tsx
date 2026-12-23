import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import { settlementService, type Settlement } from "./settlementService";

const saved: Settlement = {
  id: 7, payerId: 1, payeeId: 2, amount: 50, status: "MARKED_PAID",
  createdAt: "2026-12-23", updatedAt: "2026-12-23",
};
afterEach(() => vi.restoreAllMocks());

describe("RecordPaymentDialog", () => {
  it("sends the same request key when a payment is retried after a lost response", async () => {
    const create = vi.spyOn(settlementService, "createSettlement")
      .mockRejectedValueOnce(new Error("Response lost"))
      .mockResolvedValue(saved);
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RecordPaymentDialog
          groupId={3}
          currentUserId={1}
          debt={{ from: 1, to: 2, amount: 50 }}
          otherName="Bob"
          onClose={onClose}
        />
      </QueryClientProvider>,
    );
    const submit = screen.getByRole("button", { name: "Record payment" });
    fireEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(submit).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(submit);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [first, retry] = create.mock.calls;
    expect(first[1]).toBeTruthy();
    expect(retry).toEqual(first);
  });
});
