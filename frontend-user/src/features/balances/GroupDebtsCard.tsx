import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { simplificationService } from "./simplificationService";
import { MONEY_TOLERANCE } from "./ledger";
import type { Debt } from "../../types/group";
import { formatMoney } from "../../lib/money";
import { queryKeys } from "../../lib/queryKeys";

interface GroupDebtsCardProps {
  groupId: number;
  currentUserId: number;
  /** What is open in the group, already simplified when the group does that. */
  debts: Debt[];
  /** The user's balance in this group; negative when they owe. */
  currentUserBalance: number;
  memberNames: Record<number, string>;
  onRecordPayment: (debt: Debt) => void;
}

/**
 * Everything that still has to be paid in the group, the user's own payments first. When the group
 * simplifies debts this is its Suggested Settlement Plan, together with the original debts of
 * anyone who opted out of simplification.
 */
export const GroupDebtsCard = ({
  groupId,
  currentUserId,
  debts,
  currentUserBalance,
  memberNames,
  onRecordPayment,
}: GroupDebtsCardProps) => {
  const { data: plan, isLoading } = useQuery({
    queryKey: queryKeys.simplificationPlan(groupId),
    queryFn: () => simplificationService.getSimplificationPlan(groupId),
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex justify-center p-8" data-testid="plan-loader">
          <Loader2 className="animate-spin text-brand" size={24} />
        </CardContent>
      </Card>
    );
  }

  const rankOf = (debt: Debt) =>
    debt.from === currentUserId ? 0 : debt.to === currentUserId ? 1 : 2;
  const sorted = [...debts].sort((a, b) => rankOf(a) - rankOf(b) || b.amount - a.amount);

  const nameOf = (userId: number, username?: string) =>
    memberNames[userId] ?? username ?? `User ${userId}`;
  const optedOutCount = plan?.optedOutUserIds?.length ?? 0;
  // Across all groups, the plan can leave out what someone owes in this one. It can therefore not
  // promise to settle this group, and only the group's own balance can say that nothing is owed.
  const combinesAllGroups = !!plan?.simplificationEnabled && plan.scope === "CROSS_GROUP";
  const owesNothing =
    currentUserBalance >= -MONEY_TOLERANCE && !debts.some((debt) => debt.from === currentUserId);

  return (
    <Card data-testid={plan?.simplificationEnabled ? "simplification-plan-card" : "group-debts-card"}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base font-semibold">
          {plan?.simplificationEnabled ? "Suggested Settlement Plan" : "Who owes whom"}
          {combinesAllGroups && <Badge variant="secondary">Global Cross-Group Netting</Badge>}
        </CardTitle>
        {combinesAllGroups && (
          <p className="text-sm text-muted-foreground">
            This combines what members owe across all their groups, so it can differ from the balances
            in this one.
          </p>
        )}
        {debts.length > 0 && !combinesAllGroups && (
          <p className="text-sm text-muted-foreground">
            {debts.length === 1
              ? "One payment settles everyone up."
              : `${debts.length} payments settle everyone up.`}
            {owesNothing && " You don't owe anything."}
          </p>
        )}
        {plan && !plan.simplificationEnabled && (
          <p className="text-sm text-muted-foreground">
            Debt simplification is disabled for this group by governance.
          </p>
        )}
        {plan?.simplificationEnabled && optedOutCount > 0 && (
          <p className="text-sm text-muted-foreground">
            {optedOutCount === 1 ? "1 member has" : `${optedOutCount} members have`} opted out of debt
            netting, so what they owe and are owed stays exactly as it was created.
          </p>
        )}
      </CardHeader>
      <CardContent>
        {sorted.length === 0 ? (
          <>
            <p className="font-medium text-foreground">
              {combinesAllGroups
                ? "No payments suggested."
                : "No outstanding debts in this group."}
            </p>
            {owesNothing && (
              <p className="text-muted-foreground">
                {combinesAllGroups
                  ? "You don't owe anything in this group."
                  : "All balances are settled, so you don't owe anything."}
              </p>
            )}
          </>
        ) : (
          <ul className="-my-3 divide-y divide-border">
            {sorted.map((debt) => {
              const isMine = debt.from === currentUserId;
              const isForMe = debt.to === currentUserId;
              const from = nameOf(debt.from, debt.fromUsername);
              const to = nameOf(debt.to, debt.toUsername);
              return (
                <li key={`${debt.from}-${debt.to}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <p className="min-w-0 flex-1 text-sm break-words text-foreground">
                    {isMine
                      ? `You owe ${to}`
                      : isForMe
                        ? `${from} owes you`
                        : `${from} owes ${to}`}
                  </p>
                  <span
                    className={`font-semibold tabular-nums ${
                      isMine ? "text-negative" : isForMe ? "text-positive" : "text-foreground"
                    }`}
                  >
                    {formatMoney(debt.amount)}
                  </span>
                  {isMine && (
                    <Button
                      size="sm"
                      onClick={() => onRecordPayment(debt)}
                      aria-label={`Settle with ${to}`}
                    >
                      Settle
                    </Button>
                  )}
                  {isForMe && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onRecordPayment(debt)}
                      aria-label={`Record payment from ${from}`}
                    >
                      Record payment
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};
