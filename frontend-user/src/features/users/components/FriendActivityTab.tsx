import { useMemo } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowRightLeft, Receipt, Pencil, Check, X, Loader2 } from "lucide-react";
import { useDisplayNames } from "../../../hooks/useDisplayName";
import { formatDay } from "../../../lib/dates";
import { CURRENCY_SYMBOL, formatMoney } from "../../../lib/money";
import type { Expense } from "../../../types/expense";
import type { User, FriendshipSettlementDTO } from "../../../types/user";
import type { ActivityItem } from "../unifiedActivity";

interface FriendActivityTabProps {
  unifiedActivity: ActivityItem[];
  currentUserId?: number;
  friend: User;
  friendId: number;
  editingSettlementId: number | null;
  editAmount: string;
  groupNameMap: Record<number, string>;
  onStartEditing: (settlement: FriendshipSettlementDTO) => void;
  onCancelEditing: () => void;
  onSubmitEdit: (settlementId: number) => void;
  onConfirmSettlement: (settlementId: number) => void;
  confirmSettlementPending: boolean;
  updateSettlementPending: boolean;
  onSetEditAmount: (val: string) => void;
}

const STATUS: Record<
  FriendshipSettlementDTO["status"],
  { label: string; variant: "success" | "warning" | "secondary" }
> = {
  COMPLETED: { label: "Settled", variant: "success" },
  MARKED_PAID: { label: "Pending confirmation", variant: "warning" },
  PENDING: { label: "Pending", variant: "secondary" },
};

export function FriendActivityTab({
  unifiedActivity,
  currentUserId,
  friend,
  friendId,
  editingSettlementId,
  editAmount,
  groupNameMap,
  onStartEditing,
  onCancelEditing,
  onSubmitEdit,
  onConfirmSettlement,
  confirmSettlementPending,
  updateSettlementPending,
  onSetEditAmount,
}: FriendActivityTabProps) {
  // Someone other than the two of you may have paid for an expense you both share.
  const payerIds = useMemo(
    () => [
      ...new Set(
        unifiedActivity.flatMap((item) => (item.type === "expense" ? [item.data.paidBy] : [])),
      ),
    ],
    [unifiedActivity],
  );
  const payerNames = useDisplayNames(payerIds);

  /** What an expense means between the two of you. */
  const effectOf = (expense: Expense) => {
    const shareOf = (userId?: number) =>
      expense.splits.find((split) => split.userId === userId)?.shareAmount ?? 0;
    if (expense.paidBy === currentUserId) {
      return { text: `${friend.firstName}'s share ${formatMoney(shareOf(friendId))}`, tone: "text-positive" };
    }
    if (expense.paidBy === friendId) {
      return { text: `your share ${formatMoney(shareOf(currentUserId))}`, tone: "text-negative" };
    }
    return { text: "not between you two", tone: "text-muted-foreground" };
  };

  const renderExpense = (expense: Expense) => {
    const payer =
      expense.paidBy === friendId
        ? friend.firstName
        : expense.paidBy === currentUserId
          ? "You"
          : (payerNames[expense.paidBy] ?? `User ${expense.paidBy}`);
    const effect = effectOf(expense);
    return (
      <li key={`expense-${expense.id}`} className="flex items-center gap-3 py-3">
        <Receipt aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">{expense.description}</p>
          <p className="text-sm text-muted-foreground">
            {[formatDay(expense.expenseDate), groupNameMap[expense.groupId], `${payer} paid`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-semibold tabular-nums text-foreground">{formatMoney(expense.amount)}</p>
          <p className={`text-sm tabular-nums ${effect.tone}`}>{effect.text}</p>
        </div>
      </li>
    );
  };

  const renderSettlement = (settlement: FriendshipSettlementDTO) => {
    const isPayer = settlement.payerId === currentUserId;
    const isEditing = editingSettlementId === settlement.id;
    const status = STATUS[settlement.status];
    const groupId = settlement.groupId || settlement.allocations?.[0]?.groupId;

    return (
      <li key={`settlement-${settlement.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
        <ArrowRightLeft aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-medium text-foreground">
              {isPayer ? `You paid ${friend.firstName}` : `${friend.firstName} paid you`}
            </p>
            <Badge variant={status.variant}>{status.label}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {formatDay(settlement.createdAt)} ·{" "}
            {groupId ? (groupNameMap[groupId] ?? `Group #${groupId}`) : "Direct payment"}
          </p>
        </div>

        {isEditing ? (
          <div className="flex items-center gap-1">
            <span className="text-muted-foreground">{CURRENCY_SYMBOL}</span>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={editAmount}
              onChange={(e) => onSetEditAmount(e.target.value)}
              className="w-24 text-right tabular-nums"
              aria-label="New amount"
              autoFocus
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onSubmitEdit(settlement.id)}
              disabled={updateSettlementPending}
              title="Save"
            >
              {updateSettlementPending ? <Loader2 className="animate-spin" /> : <Check />}
              <span className="sr-only">Save</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={onCancelEditing} title="Cancel">
              <X />
              <span className="sr-only">Cancel</span>
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-1">
            <p className="font-semibold tabular-nums text-foreground">
              {formatMoney(settlement.amount)}
            </p>
            {settlement.status !== "COMPLETED" && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onStartEditing(settlement)}
                title="Edit payment"
              >
                <Pencil />
                <span className="sr-only">Edit payment</span>
              </Button>
            )}
          </div>
        )}

        {!isPayer && settlement.status === "MARKED_PAID" && (
          <Button
            size="sm"
            onClick={() => onConfirmSettlement(settlement.id)}
            disabled={confirmSettlementPending}
          >
            {confirmSettlementPending && <Loader2 className="animate-spin" aria-hidden />}
            Confirm receipt
          </Button>
        )}
      </li>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Shared Activity</CardTitle>
      </CardHeader>
      <CardContent>
        {unifiedActivity.length > 0 ? (
          <ul className="-my-3 divide-y divide-border">
            {unifiedActivity.map((item) =>
              item.type === "expense" ? renderExpense(item.data) : renderSettlement(item.data),
            )}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            Nothing yet. Expenses you share and payments between you will show up here.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
