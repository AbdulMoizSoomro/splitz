import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settlementService, type Settlement } from "../balances/settlementService";
import { useAuthStore } from "../../store/authStore";
import FriendshipSettlementModal from "./FriendshipSettlementModal";
import { friendService } from "./friendService";

const flat = { groupId: 3, groupName: "Flat", balance: -50 };
const trip = { groupId: 4, groupName: "Trip", balance: -50 };

const balanceWith = (...groupBalances: (typeof flat)[]) =>
  ({ netBalance: -50, directBalance: 0, groupBalances }) as unknown as Awaited<
    ReturnType<typeof friendService.getNetBalance>
  >;

const refusal = (status: number, data: unknown) =>
  new AxiosError("Refused", undefined, undefined, undefined, { status, data } as AxiosResponse);

const groupGone = refusal(404, { detail: "Group not found" });

function openDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <FriendshipSettlementModal
        isOpen
        onClose={() => {}}
        friend={{ id: 2, firstName: "Mina" }}
        suggestedAmount={-50}
      />
    </QueryClientProvider>,
  );
  return client;
}

/** Saves, and waits until the answer has been dealt with. */
async function save() {
  const button = screen.getByRole("button", { name: "Save settlement" });
  const sent = vi.mocked(settlementService.createSettlement).mock.calls.length;
  fireEvent.click(button);
  await waitFor(() => expect(settlementService.createSettlement).toHaveBeenCalledTimes(sent + 1));
  await waitFor(() => expect(button.querySelector(".animate-spin")).toBeNull());
}

describe("FriendshipSettlementModal when a group is deleted while it is open", () => {
  const create = vi.spyOn(settlementService, "createSettlement");
  const getBalance = vi.spyOn(friendService, "getNetBalance");

  beforeEach(() => {
    useAuthStore.setState({ user: { id: 1 } } as never);
    create.mockReset();
    getBalance.mockReset().mockResolvedValueOnce(balanceWith(flat));
  });
  afterEach(() => useAuthStore.setState({ user: null } as never));

  it("allocates again from fresh balances instead of repeating the refused payment", async () => {
    getBalance.mockResolvedValue(balanceWith(trip));
    create.mockRejectedValueOnce(groupGone).mockResolvedValue({ id: 7 } as Settlement);
    openDialog();
    await screen.findByText(/clears what is open/i);

    await save();
    expect(create.mock.calls[0][0].allocations).toEqual([{ groupId: 3, amount: 50 }]);
    await waitFor(() => expect(getBalance).toHaveBeenCalledTimes(2));

    await save();
    expect(create.mock.calls[1][0].allocations).toEqual([{ groupId: 4, amount: 50 }]);
    expect(create.mock.calls[1][1]).not.toBe(create.mock.calls[0][1]);
  });

  it("drops the deleted group from allocations the user typed", async () => {
    getBalance.mockResolvedValue(balanceWith(trip));
    create.mockRejectedValueOnce(groupGone);
    openDialog();
    fireEvent.click(await screen.findByRole("button", { name: /allocate to group debts/i }));
    expect(screen.getByLabelText("Allocate to Flat")).toHaveValue(50);

    await save();

    expect(await screen.findByLabelText("Allocate to Trip")).toHaveValue(null);
    expect(screen.queryByLabelText("Allocate to Flat")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save settlement" })).toBeDisabled();
  });

  it.each([
    ["the response was lost", new AxiosError("Network Error")],
    ["something in between answered", refusal(404, "<html>Not found</html>")],
    ["the server failed", refusal(500, { detail: "Unexpected error" })],
  ])("repeats the same payment when %s, because it may have been saved", async (_, error) => {
    getBalance.mockResolvedValue(balanceWith(trip));
    create.mockRejectedValueOnce(error).mockResolvedValue({ id: 7 } as Settlement);
    openDialog();
    await screen.findByText(/clears what is open/i);

    await save();
    await save();

    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  });

  it("repeats the same payment after a lost response even if a typed group is gone by then", async () => {
    getBalance.mockResolvedValue(balanceWith(trip));
    create
      .mockRejectedValueOnce(new AxiosError("Network Error"))
      .mockResolvedValue({ id: 7 } as Settlement);
    const client = openDialog();
    const section = await screen.findByRole("button", { name: /allocate to group debts/i });
    fireEvent.click(section);
    fireEvent.click(section);

    await save();
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["friend-balance"] });
      // Query results reach the components in a later task.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(getBalance).toHaveBeenCalledTimes(2);
    await save();

    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  });
});
