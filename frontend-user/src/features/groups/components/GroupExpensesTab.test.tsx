import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { Tabs } from "@/components/ui/tabs";
import type { Expense } from "../../../types/expense";
import type { GroupGovernance } from "../membershipGating";
import { GroupExpensesTab } from "./GroupExpensesTab";

const expense = (id: number, over: Partial<Expense> = {}): Expense => ({
  id,
  groupId: 1,
  description: `Expense ${id}`,
  amount: 30,
  currency: "USD",
  paidBy: 2,
  expenseDate: "2026-12-05",
  splits: [1, 2, 3].map((userId) => ({ id: userId, userId, splitType: "EQUAL", shareAmount: 10 })),
  createdAt: "",
  updatedAt: "",
  ...over,
});

const expenses = [
  expense(6, { description: "Pizza night", categoryId: 4 }),
  expense(5, { paidBy: 1 }),
  expense(4),
  expense(3),
  expense(2, { expenseDate: "2026-11-30" }),
  expense(1, { expenseDate: "2026-11-02", paidBy: 3 }),
];

function renderTab() {
  render(
    <Tabs value="expenses">
      <GroupExpensesTab
        groupId={1}
        sortedExpenses={expenses}
        isExpensesLoading={false}
        isExpensesError={false}
        onRetry={vi.fn()}
        categories={[{ id: 4, name: "Food & Dining", icon: "🍕", defaultCategory: true }]}
        memberNames={{ 1: "You", 2: "Ben Ito", 3: "Cleo Roy" }}
        userId={1}
        governance={{ canManageExpense: () => true } as unknown as GroupGovernance}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onDeleteExpense={vi.fn()}
      />
    </Tabs>,
  );
}

describe("GroupExpensesTab", () => {
  it("groups expenses by month and adds up the total and the user's share", () => {
    renderTab();
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "December 2026",
      "November 2026",
    ]);
    expect(screen.getByText("€180.00")).toBeInTheDocument();
    expect(screen.getByText("€60.00")).toBeInTheDocument();
  });

  it.each([
    ["description", "pizza", 1],
    ["category", "dining", 1],
    ["who paid", "cleo", 1],
  ])("finds expenses by %s", (_, query, count) => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Search expenses"), { target: { value: query } });
    expect(screen.getByText(new RegExp(`${count} of 6 expenses`))).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(count);
  });

  it("says when a search finds nothing", () => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Search expenses"), { target: { value: "zzz" } });
    expect(screen.getByText('No expenses match "zzz"')).toBeInTheDocument();
  });

  it("opens an expense to show what each person owes", () => {
    renderTab();
    const row = screen.getAllByRole("listitem")[0];
    const toggle = within(row).getByRole("button", { name: /^pizza night/i });
    expect(toggle).toHaveTextContent("you owe€10.00");
    expect(within(row).queryByText("Cleo Roy")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(row).getByText("Cleo Roy")).toBeInTheDocument();
    expect(within(row).getByText(/split: equal · food & dining/i)).toBeInTheDocument();
  });
});
