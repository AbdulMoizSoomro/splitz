import { ArrowRightLeft, Receipt } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import type { ActivityAmountTone, ActivityCardView } from "../activityStreamEngine";

const TONE: Record<ActivityAmountTone, string> = {
  positive: "text-positive",
  negative: "text-negative",
  neutral: "text-foreground",
};

/** One expense or payment in the feed. */
export function ActivityCard({ view }: { view: ActivityCardView }) {
  const Icon = view.type === "EXPENSE" ? Receipt : ArrowRightLeft;

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words text-foreground">{view.title}</p>
        <p className="text-sm text-muted-foreground">
          {view.type === "EXPENSE" && <>{view.subdetail} · </>}
          {view.group && !view.group.name ? (
            "Former group"
          ) : view.group ? (
            <Link to={`/groups/${view.group.id}`} className="font-medium hover:underline">
              {view.group.name}
            </Link>
          ) : (
            "Direct payment"
          )}
          {view.timeLabel && ` · ${view.timeLabel}`}
        </p>
        {view.status && view.status !== "COMPLETED" && (
          <Badge variant="warning" className="mt-1.5">
            {view.statusLabel}
          </Badge>
        )}
      </div>
      <p className="shrink-0 text-right text-sm">
        <span className="block text-muted-foreground">{view.amountCaption}</span>
        {view.amountLabel && (
          <span className={`block font-semibold tabular-nums ${TONE[view.amountTone]}`}>
            {view.amountLabel}
          </span>
        )}
      </p>
    </li>
  );
}
