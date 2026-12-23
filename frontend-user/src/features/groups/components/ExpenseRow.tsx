import { useId, useState } from "react";
import { ChevronDown, MoreVertical } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { Expense } from "../../../types/expense";
import type { Category } from "../../expenses/categoryService";
import { splitTypeLabel } from "../../expenses/expenseFormEngine";
import { formatDay } from "../../../lib/dates";
import { formatMoney } from "../../../lib/money";

interface ExpenseRowProps {
  expense: Expense;
  category?: Category;
  memberNames: Record<number, string>;
  userId?: number;
  canManage: boolean;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}

/** What the expense did to the current user's balance, in words rather than signs. */
function effectOn(expense: Expense, userId?: number) {
  const myShare = expense.splits.find((split) => split.userId === userId)?.shareAmount ?? 0;
  if (expense.paidBy === userId) {
    const lent = expense.amount - myShare;
    return lent > 0
      ? { label: "you lent", amount: lent, tone: "text-positive" }
      : { label: "only for you", amount: null, tone: "text-muted-foreground" };
  }
  return myShare > 0
    ? { label: "you owe", amount: myShare, tone: "text-negative" }
    : { label: "not involved", amount: null, tone: "text-muted-foreground" };
}

/** One expense. Opens to show how it was split, so every balance can be traced back to its source. */
export function ExpenseRow({
  expense,
  category,
  memberNames,
  userId,
  canManage,
  onEdit,
  onDelete,
}: ExpenseRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();

  const nameOf = (id: number) =>
    id === userId ? "You" : (memberNames[id] ?? `User ${id}`);
  const effect = effectOn(expense, userId);
  const splitType = expense.splits[0]?.splitType ?? "EQUAL";

  return (
    <li>
      <div className="flex items-center gap-1 pr-2 transition-colors hover:bg-muted/40">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={detailsId}
          onClick={() => setIsOpen(!isOpen)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg py-3 pl-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-lg"
          >
            {category?.icon ?? "🧾"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-medium break-words text-foreground">
              {expense.description}
            </span>
            <span className="block text-sm text-muted-foreground">
              {formatDay(expense.expenseDate)} · {nameOf(expense.paidBy)} paid{" "}
              {formatMoney(expense.amount)}
            </span>
          </span>
          <span className={`shrink-0 text-right text-sm ${effect.tone}`}>
            <span className="block">{effect.label}</span>
            {effect.amount !== null && (
              <span className="block font-semibold tabular-nums">{formatMoney(effect.amount)}</span>
            )}
          </span>
          <ChevronDown
            aria-hidden
            className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </button>

        {canManage && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-10"
              aria-label={`Actions for ${expense.description}`}
            >
              <MoreVertical size={18} aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(expense)}>Edit</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(expense)}>
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {isOpen && (
        <div id={detailsId} className="space-y-3 px-4 pb-4 text-sm sm:pl-17">
          <dl className="space-y-1.5">
            {expense.splits.map((split) => (
              <div key={split.userId} className="flex justify-between gap-3">
                <dt className="text-foreground">{nameOf(split.userId)}</dt>
                <dd className="font-medium tabular-nums">{formatMoney(split.shareAmount)}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border pt-3 text-muted-foreground">
            {[
              `Split: ${splitTypeLabel(splitType).toLowerCase()}`,
              category?.name,
              expense.lastModifiedBy && `last changed by ${nameOf(expense.lastModifiedBy)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {expense.notes && <p className="text-muted-foreground">{expense.notes}</p>}
        </div>
      )}
    </li>
  );
}
