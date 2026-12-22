import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import type { FriendsSummary } from "../friendsLedger";
import { formatMoney, formatSignedMoney } from "../../../lib/money";

interface FriendsSummaryBannerProps {
  summary: FriendsSummary;
}

function toneOf(amount: number): string {
  if (amount > 0) return "text-positive";
  if (amount < 0) return "text-negative";
  return "text-muted-foreground";
}

/** What the user is owed, owes, and the difference. */
export const FriendsSummaryBanner: React.FC<FriendsSummaryBannerProps> = ({ summary }) => {
  const { totalOwed, totalOwe, netBalance } = summary;
  const figures = [
    { label: "You are owed", value: formatMoney(totalOwed), tone: toneOf(totalOwed) },
    { label: "You owe", value: formatMoney(totalOwe), tone: toneOf(-totalOwe) },
    { label: "Net balance", value: formatSignedMoney(netBalance), tone: toneOf(netBalance) },
  ];

  return (
    <Card>
      <CardContent>
        <dl className="grid grid-cols-3 divide-x divide-border">
          {figures.map(({ label, value, tone }) => (
            <div key={label} className="min-w-0 px-3 first:pl-0 last:pr-0 sm:px-6">
              <dt className="truncate text-sm text-muted-foreground">{label}</dt>
              <dd className={`mt-0.5 truncate text-lg font-bold tabular-nums sm:text-2xl ${tone}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
};
