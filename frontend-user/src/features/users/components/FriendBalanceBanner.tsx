import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { User } from "../../../types/user";
import type { Group } from "../../../types/group";
import { MONEY_TOLERANCE } from "../../balances/ledger";
import { APP_CURRENCY, formatSignedMoney } from "../../../lib/money";

interface FriendBalanceBannerProps {
  friend: User;
  netBalance: number;
  directBalance: number;
  sharedGroups: Group[];
  groupBalancesMap: Record<number, number>;
  onOpenSettlementModal: () => void;
}

function toneOf(balance: number): string {
  if (balance > MONEY_TOLERANCE) return "text-positive";
  if (balance < -MONEY_TOLERANCE) return "text-negative";
  return "text-muted-foreground";
}

function BalanceRow({ label, balance }: { label: ReactNode; balance: number }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0 text-sm break-words">{label}</div>
      <span className={`shrink-0 text-sm font-semibold tabular-nums ${toneOf(balance)}`}>
        {formatSignedMoney(balance)}
      </span>
    </li>
  );
}

/** What is open with one person, and which groups and direct payments it comes from. */
export function FriendBalanceBanner({
  friend,
  netBalance,
  directBalance,
  sharedGroups,
  groupBalancesMap,
  onOpenSettlementModal,
}: FriendBalanceBannerProps) {
  const isOwed = netBalance > MONEY_TOLERANCE;
  const isOwing = netBalance < -MONEY_TOLERANCE;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">
              {isOwed
                ? `${friend.firstName} owes you`
                : isOwing
                  ? `You owe ${friend.firstName}`
                  : "You are all settled up!"}
            </p>
            <p className={`mt-0.5 flex items-baseline gap-1.5 text-3xl font-bold tabular-nums ${toneOf(netBalance)}`}>
              <span>
                {isOwed ? "+" : ""}
                {(isOwed || isOwing ? netBalance : 0).toFixed(2)}
              </span>
              <span className="text-base font-medium">{APP_CURRENCY}</span>
            </p>
          </div>
          <Button
            variant={isOwing ? "default" : "outline"}
            className="w-full"
            onClick={onOpenSettlementModal}
          >
            {isOwed || isOwing ? "Settle debt" : "Record a payment"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-semibold">Shared Groups</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="-my-2.5 divide-y divide-border">
            {sharedGroups.map((group) => (
              <BalanceRow
                key={group.id}
                label={
                  <Link to={`/groups/${group.id}`} className="font-medium hover:underline">
                    {group.name}
                  </Link>
                }
                balance={groupBalancesMap[group.id] ?? 0}
              />
            ))}
            <BalanceRow
              label={
                <>
                  <p className="font-medium">Direct balance</p>
                  <p className="text-muted-foreground">Payments outside a group</p>
                </>
              }
              balance={directBalance}
            />
          </ul>
          {sharedGroups.some((group) => group.members.length > 2) && (
            <p className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">
              Groups that simplify debts show the simplified amount, which can differ from adding up
              the expenses on this page.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
