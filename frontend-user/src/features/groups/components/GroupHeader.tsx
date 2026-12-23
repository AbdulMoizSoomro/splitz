import { ArrowLeft, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Group } from "../../../types/group";
import { MONEY_TOLERANCE } from "../../balances/ledger";
import { formatMoney } from "../../../lib/money";

interface GroupHeaderProps {
  group: Group;
  isBalancesLoading: boolean;
  isBalancesError: boolean;
  currentUserBalance: number;
  onAddExpense: () => void;
  /** Left out while the balances are already on screen. */
  onViewBalances?: () => void;
}

/** The group's name, where the user stands in it, and the two things to do about that. */
export function GroupHeader({
  group,
  isBalancesLoading,
  isBalancesError,
  currentUserBalance,
  onAddExpense,
  onViewBalances,
}: GroupHeaderProps) {
  const isOwed = currentUserBalance > MONEY_TOLERANCE;
  const isOwing = currentUserBalance < -MONEY_TOLERANCE;

  const standing = () => {
    if (isBalancesLoading) return "Loading your balance…";
    // Without this a failed request would read as "settled up".
    if (isBalancesError) return "Couldn't load your balance";
    if (isOwed) return `You are owed ${formatMoney(currentUserBalance)}`;
    if (isOwing) return `You owe ${formatMoney(-currentUserBalance)}`;
    return "You're settled up in this group";
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <Link
          to="/groups"
          aria-label="Back to groups"
          className={buttonVariants({ variant: "ghost", size: "icon", className: "-ml-2" })}
        >
          <ArrowLeft aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl leading-8 font-bold break-words text-foreground">{group.name}</h1>
          {group.description && (
            <p className="text-sm text-muted-foreground">{group.description}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <p
          className={`text-lg font-semibold ${
            isOwed ? "text-positive" : isOwing ? "text-negative" : "text-muted-foreground"
          }`}
        >
          {standing()}
        </p>
        <div className="flex gap-2">
          {onViewBalances && (
            <Button variant="outline" onClick={onViewBalances}>
              {isOwing ? "See who to pay" : "View balances"}
            </Button>
          )}
          <Button onClick={onAddExpense}>
            <Plus aria-hidden />
            Add expense
          </Button>
        </div>
      </div>
    </div>
  );
}
