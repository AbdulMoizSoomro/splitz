import { useMemo, useState } from "react";
import { Loader2, Plus, Receipt, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/empty-state";
import { LoadError } from "@/components/load-error";
import type { Expense } from "../../../types/expense";
import type { Category } from "../../expenses/categoryService";
import type { GroupGovernance } from "../membershipGating";
import { formatMonth } from "../../../lib/dates";
import { formatMoney } from "../../../lib/money";
import { CopyInviteLink } from "./CopyInviteLink";
import { ExpenseRow } from "./ExpenseRow";

/** Below this many expenses, reading the list is quicker than searching it. */
const SEARCH_FROM = 6;

interface GroupExpensesTabProps {
  groupId: number;
  sortedExpenses: Expense[];
  isExpensesLoading: boolean;
  isExpensesError: boolean;
  onRetry: () => void;
  categories?: Category[];
  memberNames: Record<number, string>;
  userId?: number;
  governance: GroupGovernance;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expense: Expense) => void;
}

export function GroupExpensesTab({
  groupId,
  sortedExpenses,
  isExpensesLoading,
  isExpensesError,
  onRetry,
  categories,
  memberNames,
  userId,
  governance,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: GroupExpensesTabProps) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  const categoryById = useMemo(
    () => new Map(categories?.map((category) => [category.id, category])),
    [categories],
  );

  const shown = !query
    ? sortedExpenses
    : sortedExpenses.filter((expense) =>
        [
          expense.description,
          expense.notes,
          memberNames[expense.paidBy],
          categoryById.get(expense.categoryId ?? 0)?.name,
        ].some((text) => text?.toLowerCase().includes(query)),
      );

  // Already newest first, so expenses of one month are next to each other.
  const months: { label: string; expenses: Expense[] }[] = [];
  for (const expense of shown) {
    const label = formatMonth(expense.expenseDate);
    const current = months[months.length - 1];
    if (current?.label === label) current.expenses.push(expense);
    else months.push({ label, expenses: [expense] });
  }

  const total = shown.reduce((sum, expense) => sum + expense.amount, 0);
  const myTotal = shown.reduce(
    (sum, expense) =>
      sum + (expense.splits.find((split) => split.userId === userId)?.shareAmount ?? 0),
    0,
  );

  const renderContent = () => {
    if (isExpensesLoading) {
      return (
        <div className="flex justify-center p-8" data-testid="loader">
          <Loader2 className="animate-spin text-brand" size={24} />
        </div>
      );
    }
    if (isExpensesError) {
      return <LoadError what="this group's expenses" onRetry={onRetry} />;
    }
    if (sortedExpenses.length === 0) {
      return (
        <EmptyState
          icon={Receipt}
          title="No expenses yet"
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="outline" onClick={onAddExpense}>
                <Plus aria-hidden />
                Add expense
              </Button>
              {governance.canManageMembers && <CopyInviteLink groupId={groupId} />}
            </div>
          }
        >
          Add the first thing someone paid for, and Splitz keeps track of who owes what.
        </EmptyState>
      );
    }
    return (
      <div className="space-y-5">
        <div className="space-y-3">
          {sortedExpenses.length >= SEARCH_FROM && (
            <div className="relative">
              <Search
                aria-hidden
                className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by description, person or category"
                aria-label="Search expenses"
                className="pl-9"
              />
            </div>
          )}
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {query ? `${shown.length} of ${sortedExpenses.length} expenses` : "Total spent"}{" "}
            {shown.length > 0 && (
              <>
                {query && "· "}
                <span className="font-medium text-foreground">{formatMoney(total)}</span> · your
                share <span className="font-medium text-foreground">{formatMoney(myTotal)}</span>
              </>
            )}
          </p>
        </div>

        {shown.length === 0 ? (
          <EmptyState icon={Search} title={`No expenses match "${search.trim()}"`} />
        ) : (
          months.map(({ label, expenses }) => (
            <section key={label}>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">{label}</h2>
              <Card className="py-0">
                <ul className="divide-y divide-border">
                  {expenses.map((expense) => (
                    <ExpenseRow
                      key={expense.id}
                      expense={expense}
                      category={categoryById.get(expense.categoryId ?? 0)}
                      memberNames={memberNames}
                      userId={userId}
                      canManage={governance.canManageExpense(expense)}
                      onEdit={onEditExpense}
                      onDelete={onDeleteExpense}
                    />
                  ))}
                </ul>
              </Card>
            </section>
          ))
        )}
      </div>
    );
  };

  return <TabsContent value="expenses">{renderContent()}</TabsContent>;
}
