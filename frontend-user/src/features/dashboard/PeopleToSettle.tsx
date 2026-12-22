import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PersonAvatar } from "@/components/person-avatar";
import type { Counterparty } from "../balances/ledger";
import FriendshipSettlementModal from "../users/FriendshipSettlementModal";
import { formatMoney } from "../../lib/money";

const MAX_SHOWN = 5;

/** The people with an open balance, largest first, each one step away from being settled. */
export function PeopleToSettle({ people }: { people: Counterparty[] }) {
  const [settling, setSettling] = useState<Counterparty | null>(null);
  const shown = [...people]
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
    .slice(0, MAX_SHOWN);

  return (
    <Card>
      <CardContent>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nobody owes anyone anything right now.
          </p>
        ) : (
          <ul className="-my-2 divide-y divide-border">
            {shown.map((person) => (
              <li key={person.userId} className="flex items-center gap-3 py-2.5">
                <PersonAvatar name={person.name} />
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/friends/${person.userId}`}
                    className="block truncate text-sm font-medium text-foreground hover:underline"
                  >
                    {person.name}
                  </Link>
                  <p
                    className={`text-sm font-medium ${person.balance < 0 ? "text-negative" : "text-positive"}`}
                  >
                    {person.balance < 0
                      ? `You owe ${formatMoney(-person.balance)}`
                      : `Owes you ${formatMoney(person.balance)}`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={person.balance < 0 ? "default" : "outline"}
                  onClick={() => setSettling(person)}
                  aria-label={`Settle up with ${person.name}`}
                >
                  Settle up
                </Button>
              </li>
            ))}
          </ul>
        )}
        {people.length > MAX_SHOWN && (
          <Link
            to="/friends"
            className="mt-3 inline-block text-sm font-medium text-brand hover:underline"
          >
            See all {people.length} people
          </Link>
        )}
      </CardContent>
      {settling && (
        <FriendshipSettlementModal
          isOpen
          onClose={() => setSettling(null)}
          friend={{ id: settling.userId, firstName: settling.firstName || settling.name }}
          suggestedAmount={settling.balance}
        />
      )}
    </Card>
  );
}
