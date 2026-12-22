import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GroupDebtsCard } from "./GroupDebtsCard";
import { simplificationService } from "./simplificationService";
import type { DebtSimplificationPlan } from "../../types/simplification";
import type { Debt } from "../../types/group";

vi.mock("./simplificationService");

const ME = 1;
const names = { 1: "You", 2: "Ben Ito", 3: "Cleo Roy" };
const benOwesCleo: Debt = { from: 2, to: 3, amount: 100 };
const cleoOwesMe: Debt = { from: 3, to: ME, amount: 5 };
const iOweBen: Debt = { from: ME, to: 2, amount: 20 };

function mockPlan(over: Partial<DebtSimplificationPlan> = {}) {
  vi.mocked(simplificationService.getSimplificationPlan).mockResolvedValue({
    groupId: 1,
    status: "PROPOSED",
    simplificationEnabled: true,
    originalTransactionCount: 0,
    simplifiedTransactionCount: 0,
    totalDebtVolume: 0,
    optedOutUserIds: [],
    transactions: [],
    ...over,
  });
}

function renderCard(debts: Debt[], onRecordPayment = vi.fn()) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <GroupDebtsCard
        groupId={1}
        currentUserId={ME}
        debts={debts}
        memberNames={names}
        onRecordPayment={onRecordPayment}
      />
    </QueryClientProvider>,
  );
  return onRecordPayment;
}

describe("GroupDebtsCard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists every debt by name, the user's own first", async () => {
    mockPlan();
    renderCard([benOwesCleo, cleoOwesMe, iOweBen]);

    expect(await screen.findByText("Suggested Settlement Plan")).toBeInTheDocument();
    expect(screen.getByText("3 payments settle everyone up.")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem").map((row) => row.querySelector("p")?.textContent);
    expect(rows).toEqual(["You owe Ben Ito", "Cleo Roy owes you", "Ben Ito owes Cleo Roy"]);
  });

  it("lets either side record a payment, but not an outsider", async () => {
    mockPlan();
    const onRecordPayment = renderCard([benOwesCleo, cleoOwesMe, iOweBen]);

    fireEvent.click(await screen.findByRole("button", { name: "Settle with Ben Ito" }));
    expect(onRecordPayment).toHaveBeenLastCalledWith(iOweBen);
    fireEvent.click(screen.getByRole("button", { name: "Record payment from Cleo Roy" }));
    expect(onRecordPayment).toHaveBeenLastCalledWith(cleoOwesMe);

    const [, , betweenOthers] = screen.getAllByRole("listitem");
    expect(within(betweenOthers).queryByRole("button")).not.toBeInTheDocument();
  });

  it("says so when nothing is open", async () => {
    mockPlan();
    renderCard([]);
    expect(await screen.findByText("No outstanding debts in this group.")).toBeInTheDocument();
    expect(screen.getByText(/all balances are settled/i)).toBeInTheDocument();
  });

  it("does not call the debts a suggested plan when the group does not simplify them", async () => {
    mockPlan({ simplificationEnabled: false });
    renderCard([benOwesCleo]);

    expect(await screen.findByText("Who owes whom")).toBeInTheDocument();
    expect(
      screen.getByText("Debt simplification is disabled for this group by governance."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Suggested Settlement Plan")).not.toBeInTheDocument();
  });

  it.each([
    ["every payment is between others", [benOwesCleo], 1],
    ["one payment is their own", [benOwesCleo, iOweBen], 0],
  ])("tells the user whether they owe anything when %s", async (_, debts, mentions) => {
    mockPlan();
    renderCard(debts);

    expect(await screen.findByText(/settles? everyone up/i)).toBeInTheDocument();
    expect(screen.queryAllByText(/you don't owe anything/i)).toHaveLength(mentions);
  });

  it("explains why the debts of someone who opted out are not simplified", async () => {
    mockPlan({ optedOutUserIds: [2] });
    renderCard([benOwesCleo]);
    expect(await screen.findByText(/1 member has opted out of debt netting/i)).toBeInTheDocument();
  });
});
