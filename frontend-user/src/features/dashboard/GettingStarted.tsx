import { Link } from "react-router-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const STEPS = [
  { title: "Create a group", text: "One per flat, trip or project. Add the people who share the costs." },
  { title: "Add what you paid", text: "Split it equally, by exact amounts, percentages or shares." },
  { title: "Settle up", text: "Splitz works out who owes whom, in as few payments as possible." },
];

/** First visit: says how the app works and leads to the one thing that has to happen first. */
export function GettingStarted({ onCreateGroup }: { onCreateGroup: () => void }) {
  return (
    <Card>
      <CardContent className="space-y-6 py-2 sm:px-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Welcome to Splitz</h1>
          <p className="mt-1 text-base text-muted-foreground">
            Share costs with other people without keeping score yourself.
          </p>
        </div>
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span
                aria-hidden
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand/15 text-sm font-semibold text-brand"
              >
                {index + 1}
              </span>
              <div>
                <h2 className="text-base font-medium text-foreground">{step.title}</h2>
                <p className="text-sm text-muted-foreground">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3">
          <Button onClick={onCreateGroup}>Create group</Button>
          <Link to="/friends" className={buttonVariants({ variant: "outline" })}>
            Find friends first
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
