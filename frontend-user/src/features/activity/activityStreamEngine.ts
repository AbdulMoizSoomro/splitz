import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { activityService } from "./activityService";
import { groupService } from "../groups/groupService";
import { useAuthStore } from "../../store/authStore";
import { useDisplayNames } from "../../hooks/useDisplayName";
import { formatDay, formatTime, isDateOnly, parseDate } from "../../lib/dates";
import { formatMoney } from "../../lib/money";
import { queryKeys } from "../../lib/queryKeys";
import type { Expense, ExpenseSplit } from "../../types/expense";
import type { Settlement } from "../balances/settlementService";

// ---------------------------------------------------------------------------
// Pure activity-stream domain.
//
// The merge of global expenses and settlements into one typed feed, the filter
// predicate, and the day-bucket split all live here as pure functions, so a
// view (or a test) never needs to parse ISO strings or sort a mixed feed itself.
// ---------------------------------------------------------------------------

export type ActivityKind = "EXPENSE" | "SETTLEMENT";
export type ActivityFilter = "ALL" | ActivityKind;

/** The fixed filter vocabulary, shared by the engine and any view. */
export const ACTIVITY_FILTERS: readonly ActivityFilter[] = [
  "ALL",
  "EXPENSE",
  "SETTLEMENT",
] as const;

const FILTER_LABELS: Record<ActivityFilter, string> = {
  ALL: "Everything",
  EXPENSE: "Expenses",
  SETTLEMENT: "Payments",
};

/** Human label for a filter pill. */
export function activityFilterLabel(filter: ActivityFilter): string {
  return FILTER_LABELS[filter];
}

interface ExpenseEntry {
  id: number;
  type: "EXPENSE";
  date: string;
  description: string;
  amount: number;
  paidBy: number;
  groupId: number;
  splits: ExpenseSplit[];
}

interface SettlementEntry {
  id: number;
  type: "SETTLEMENT";
  date: string;
  amount: number;
  payerId: number;
  payeeId: number;
  groupId?: number;
  status: Settlement["status"];
}

export type ActivityEntry = ExpenseEntry | SettlementEntry;

export interface ActivityNameResolver {
  nameOf: (userId: number) => string;
  /** Undefined for a group that was deleted or that the user has left. */
  groupNameOf: (groupId: number) => string | undefined;
}

export type ActivityCardVariant =
  | "expense-payer"
  | "expense-owe"
  | "expense-uninvolved"
  | "settlement-payer"
  | "settlement-payee"
  | "settlement-other";

export type ActivityAmountTone = "positive" | "negative" | "neutral";

export interface ActivityCardView {
  key: string;
  type: ActivityKind;
  variant: ActivityCardVariant;
  title: string;
  subdetail: string;
  /** The amount that concerns the current user; empty when the entry does not involve them. */
  amountLabel: string;
  /** What that amount is, in words, so no one has to interpret a plus or minus sign. */
  amountCaption: string;
  amountTone: ActivityAmountTone;
  dateLabel: string;
  /** Empty for expenses, which are recorded by day. */
  timeLabel: string;
  /** The name is missing when the user can no longer open the group. */
  group?: { id: number; name?: string };
  isDirect?: boolean;
  status?: Settlement["status"];
  statusLabel?: string;
}

export interface ActivityBucket {
  label: string;
  items: ActivityEntry[];
}

export interface GroupedActivity {
  label: string;
  items: ActivityCardView[];
}

// --- Feed construction -----------------------------------------------------

function expenseDate(e: Expense): string {
  return e.expenseDate || e.createdAt || "";
}

function settlementDate(s: Settlement): string {
  return s.settledAt || s.confirmedAt || s.paidAt || s.createdAt || "";
}

/**
 * Merges global expenses and settlements into one typed, newest-first feed.
 * Either side may be absent.
 */
export function combineFeed(
  expenses: Expense[] | undefined,
  settlements: Settlement[] | undefined,
): ActivityEntry[] {
  const items: ActivityEntry[] = [];

  (expenses ?? []).forEach((e) => {
    items.push({
      id: e.id,
      type: "EXPENSE",
      date: expenseDate(e),
      description: e.description,
      amount: e.amount,
      paidBy: e.paidBy,
      groupId: e.groupId,
      splits: e.splits,
    });
  });

  (settlements ?? []).forEach((s) => {
    items.push({
      id: s.id,
      type: "SETTLEMENT",
      date: settlementDate(s),
      amount: s.amount,
      payerId: s.payerId,
      payeeId: s.payeeId,
      groupId:
        // Direct settlements carry `groupId: 0`; treat it as "no group".
        s.groupId && s.groupId > 0 ? s.groupId : undefined,
      status: s.status,
    });
  });

  return items.sort((a, b) => {
    const ta = parseDate(a.date).getTime();
    const tb = parseDate(b.date).getTime();
    // Unparseable dates sort last, preserving input order between themselves.
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return tb - ta;
  });
}

// --- Filter predicate ------------------------------------------------------

/** Keeps only the feed entries matching the selected type filter. */
export function applyFilter(
  feed: ActivityEntry[],
  filter: ActivityFilter,
): ActivityEntry[] {
  if (filter === "ALL") return feed;
  return feed.filter((entry) => entry.type === filter);
}

// --- Date bucketing --------------------------------------------------------

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function labelFor(parsed: Date): string {
  return `${MONTHS[parsed.getMonth()]} ${parsed.getDate()}, ${parsed.getFullYear()}`;
}

/**
 * Bucket label for an ISO date relative to `now` — "Today", "Yesterday", or a
 * calendar label ("Jan 3, 2026"). Unknown/empty dates land in "Unknown".
 */
export function bucketLabelFor(dateStr: string, now: Date): string {
  if (!dateStr) return "Unknown";
  const parsed = parseDate(dateStr);
  if (Number.isNaN(parsed.getTime())) return "Unknown";

  if (sameDay(parsed, now)) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(parsed, yesterday)) return "Yesterday";

  return labelFor(parsed);
}

/**
 * Groups a feed into day buckets preserving feed order. The input is assumed
 * sorted newest-first; each bucket keeps its items in that order.
 */
export function bucketize(
  entries: ActivityEntry[],
  now: Date,
): ActivityBucket[] {
  const buckets: ActivityBucket[] = [];
  for (const entry of entries) {
    const l = bucketLabelFor(entry.date, now);
    const last = buckets[buckets.length - 1];
    if (last && last.label === l) {
      last.items.push(entry);
    } else {
      buckets.push({ label: l, items: [entry] });
    }
  }
  return buckets;
}

// --- Card building ---------------------------------------------------------

const STATUS_LABELS: Record<Settlement["status"], string> = {
  PENDING: "Pending",
  MARKED_PAID: "Waiting for confirmation",
  COMPLETED: "Confirmed",
};

export function formatDateTime(
  dateStr: string,
): { dateLabel: string; timeLabel: string } {
  if (!dateStr || Number.isNaN(parseDate(dateStr).getTime())) {
    return { dateLabel: "Unknown date", timeLabel: "" };
  }
  return {
    dateLabel: formatDay(dateStr),
    timeLabel: isDateOnly(dateStr) ? "" : formatTime(dateStr),
  };
}

/**
 * Build the full display model for one feed entry against the current user:
 * titles, money strings, tones, and group/navigation metadata. Pure, so the
 * whole match/title/grammar is unit-tested without a view.
 */
export function buildCardView(
  entry: ActivityEntry,
  currentUserId: number,
  resolver: ActivityNameResolver,
): ActivityCardView {
  const { dateLabel, timeLabel } = formatDateTime(entry.date);

  if (entry.type === "EXPENSE") {
    const isPayer = entry.paidBy === currentUserId;
    const mySplit = entry.splits.find((s) => s.userId === currentUserId);
    const myShare = mySplit ? mySplit.shareAmount : 0;

    const payerName = isPayer ? "You" : resolver.nameOf(entry.paidBy);
    const title = `${payerName} paid for "${entry.description}"`;
    const subdetail = `${payerName} paid ${formatMoney(entry.amount)}`;
    let amountLabel = "";
    let amountCaption = "not involved";
    let amountTone: ActivityAmountTone = "neutral";

    if (isPayer) {
      const lent = entry.amount - myShare;
      if (lent > 0) {
        amountLabel = formatMoney(lent);
        amountCaption = "you lent";
        amountTone = "positive";
      } else {
        amountCaption = "only for you";
      }
    } else if (mySplit) {
      amountLabel = formatMoney(myShare);
      amountCaption = "you owe";
      amountTone = "negative";
    }

    return {
      key: `expense-${entry.id}`,
      type: "EXPENSE",
      variant: isPayer
        ? "expense-payer"
        : mySplit
          ? "expense-owe"
          : "expense-uninvolved",
      title,
      subdetail,
      amountLabel,
      amountCaption,
      amountTone,
      dateLabel,
      timeLabel,
      group: {
        id: entry.groupId,
        name: resolver.groupNameOf(entry.groupId),
      },
    };
  }

  // settlement
  const isPayer = entry.payerId === currentUserId;
  const isPayee = entry.payeeId === currentUserId;
  const payerName = resolver.nameOf(entry.payerId);
  const payeeName = resolver.nameOf(entry.payeeId);

  const title = isPayer
    ? `You paid ${payeeName}`
    : isPayee
      ? `${payerName} paid you`
      : `${payerName} paid ${payeeName}`;

  const card: ActivityCardView = {
    key: `settlement-${entry.id}`,
    type: "SETTLEMENT",
    variant: isPayer
      ? "settlement-payer"
      : isPayee
        ? "settlement-payee"
        : "settlement-other",
    title,
    subdetail: "Payment",
    amountLabel: formatMoney(entry.amount),
    // A payment settles a debt rather than creating one, so it is neither owed nor owing.
    amountCaption: isPayer ? "you sent" : isPayee ? "you received" : "",
    amountTone: "neutral",
    dateLabel,
    timeLabel,
    status: entry.status,
    statusLabel: STATUS_LABELS[entry.status],
  };

  if (entry.groupId) {
    card.group = {
      id: entry.groupId,
      name: resolver.groupNameOf(entry.groupId),
    };
  } else {
    card.isDirect = true;
  }

  return card;
}

// ---------------------------------------------------------------------------
// Hook — owns the queries and name resolution; exposes the grouped feed.
// ---------------------------------------------------------------------------

export function useActivityStreamEngine() {
  const { user } = useAuthStore();
  const currentUserId = Number(user?.id);
  const [filter, setFilter] = useState<ActivityFilter>("ALL");

  const activityQuery = useQuery({
    queryKey: queryKeys.globalActivity(),
    queryFn: () => activityService.getGlobalActivity(),
  });

  const groupsQuery = useQuery({
    queryKey: ["groups"],
    queryFn: () => groupService.getGroups(),
  });

  const uniqueUserIds = useMemo(() => {
    if (!activityQuery.data) return [];
    const ids = new Set<number>();
    activityQuery.data.expenses.forEach((e) => ids.add(e.paidBy));
    activityQuery.data.settlements.forEach((s) => {
      ids.add(s.payerId);
      ids.add(s.payeeId);
    });
    return [...ids];
  }, [activityQuery.data]);

  const nameMap = useDisplayNames(uniqueUserIds);

  const resolver: ActivityNameResolver = useMemo(
    () => ({
      nameOf: (userId) => nameMap[userId] ?? `User ${userId}`,
      // Until the groups are loaded, a missing one says nothing about whether it still exists.
      groupNameOf: (groupId) =>
        groupsQuery.data
          ? groupsQuery.data.find((g) => g.id === groupId)?.name
          : `Group #${groupId}`,
    }),
    [nameMap, groupsQuery.data],
  );

  const groupedActivity = useMemo(() => {
    const feed = applyFilter(
      combineFeed(
        activityQuery.data?.expenses,
        activityQuery.data?.settlements,
      ),
      filter,
    );
    return bucketize(feed, new Date()).map((bucket): GroupedActivity => ({
      label: bucket.label,
      items: bucket.items.map((e) => buildCardView(e, currentUserId, resolver)),
    }));
  }, [activityQuery.data, filter, currentUserId, resolver]);

  return {
    groupedActivity,
    filter,
    setFilter,
    isLoading: activityQuery.isLoading,
    isError: activityQuery.isLoadingError,
    retry: () => void activityQuery.refetch(),
  };
}

export type ActivityStreamEngine = ReturnType<typeof useActivityStreamEngine>;