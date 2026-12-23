import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { LoadError } from "@/components/load-error";
import ExpenseModal from "../expenses/ExpenseModal";
import type { Group } from "../../types/group";
import { MONEY_TOLERANCE } from "../balances/ledger";
import { useLedger } from "../../hooks/useLedger";
import { formatMoney } from "../../lib/money";

function GroupBalance({ balance }: { balance: number }) {
  if (balance > MONEY_TOLERANCE) {
    return <span className="font-medium text-positive">You are owed {formatMoney(balance)}</span>;
  }
  if (balance < -MONEY_TOLERANCE) {
    return <span className="font-medium text-negative">You owe {formatMoney(-balance)}</span>;
  }
  return <span className="text-muted-foreground">Settled up</span>;
}

const GroupList = () => {
  const [expenseGroup, setExpenseGroup] = useState<Group | null>(null);
  const { groups, ledger, groupsLoading, balancesLoading, isError, retry } = useLedger();

  if (groupsLoading) {
    return (
      <div className="flex justify-center py-8" data-testid="loader">
        <Loader2 className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  if (isError) {
    return <LoadError what="your groups" onRetry={retry} />;
  }

  if (!groups || groups.length === 0) {
    return (
      <EmptyState icon={UsersRound} title="No groups found">
        Create a group to start splitting expenses with friends.
      </EmptyState>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {groups.map((group) => {
          const memberCount = group.members?.length ?? 0;
          return (
            // The link's ::after covers the card, so the whole card opens the group while the
            // button above it stays a separate control.
            <Card
              key={group.id}
              className="relative transition-colors hover:bg-muted/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring"
            >
              <CardContent className="flex h-full flex-col gap-3">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-lg font-semibold text-brand"
                  >
                    {group.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-semibold text-foreground">
                      <Link
                        to={`/groups/${group.id}`}
                        className="outline-none after:absolute after:inset-0"
                      >
                        {group.name}
                      </Link>
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {memberCount === 1 ? "Only you" : `${memberCount} people`}
                    </p>
                  </div>
                </div>
                {group.description && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">{group.description}</p>
                )}
                <div className="mt-auto flex items-center justify-between gap-2">
                  <div className="text-sm">
                    {balancesLoading ? (
                      <span className="text-muted-foreground">Loading balance…</span>
                    ) : (
                      <GroupBalance
                        balance={
                          ledger?.groupPositions.find((p) => p.groupId === group.id)?.balance ?? 0
                        }
                      />
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="relative"
                    onClick={() => setExpenseGroup(group)}
                  >
                    <Plus aria-hidden />
                    Add expense
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {expenseGroup && (
        <ExpenseModal isOpen onClose={() => setExpenseGroup(null)} group={expenseGroup} />
      )}
    </>
  );
};

export default GroupList;
