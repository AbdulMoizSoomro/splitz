import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/load-error";
import { groupService } from "./groupService";
import { useDisplayNames } from "../../hooks/useDisplayName";
import { formatDay, formatTime } from "../../lib/dates";
import { queryKeys } from "../../lib/queryKeys";
import type { ActivityLog, ActivityLogType } from "../../types/activity";

const PAGE_SIZE = 8;

const EVENTS: Record<ActivityLogType, { icon: LucideIcon; verb: string }> = {
  EXPENSE_CREATED: { icon: Plus, verb: "added" },
  EXPENSE_UPDATED: { icon: Pencil, verb: "updated" },
  EXPENSE_DELETED: { icon: Trash2, verb: "deleted" },
};

/**
 * Turns the server's change summary ("amount: 10.00 -> 25.00; paidBy changed; splits: modified;")
 * into one readable line per change.
 */
function describeChanges(details?: string): string[] {
  return (details ?? "")
    .split(/;(?:\s|$)/)
    .map((change) =>
      change
        .trim()
        .replace("paidBy changed", "payer changed")
        .replace(/^splits: \w+$/, "split updated")
        .replace(" -> ", " → "),
    )
    .filter(Boolean)
    .map((change) => change[0].toUpperCase() + change.slice(1));
}

/** Who added, changed or deleted which expense, newest first. A record, not a place to edit from. */
const GroupActivity = ({ groupId }: { groupId: number }) => {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { data: activities = [], isLoading, isLoadingError, refetch } = useQuery({
    queryKey: queryKeys.groupActivity(groupId),
    queryFn: () => groupService.getGroupActivity(groupId),
  });

  const actorIds = useMemo(
    () => [...new Set(activities.map((activity: ActivityLog) => activity.actorId))],
    [activities],
  );
  const nameMap = useDisplayNames(actorIds);

  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="animate-spin text-brand" />
      </div>
    );
  }

  if (isLoadingError) {
    return <LoadError what="the activity" onRetry={() => void refetch()} />;
  }

  if (activities.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No activity yet. Added, changed and deleted expenses are recorded here.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="space-y-4">
        {activities.slice(0, limit).map((activity: ActivityLog) => {
          const { icon: Icon, verb } = EVENTS[activity.type];
          return (
            <li key={activity.id} className="flex gap-3 text-sm">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="break-words text-foreground">
                  {`${nameMap[activity.actorId] ?? `User ${activity.actorId}`} ${verb} "${activity.entityName}"`}
                </p>
                {describeChanges(activity.details).map((change) => (
                  <p key={change} className="break-words text-muted-foreground">
                    {change}
                  </p>
                ))}
                <p className="text-muted-foreground">
                  {formatDay(activity.timestamp)}, {formatTime(activity.timestamp)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {activities.length > limit && (
        <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE_SIZE)}>
          Show older
        </Button>
      )}
    </div>
  );
};

export default GroupActivity;
