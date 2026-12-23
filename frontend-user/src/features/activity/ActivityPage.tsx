import { useState } from "react";
import { Loader2, Receipt } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { LoadError } from "@/components/load-error";
import { useActivityStreamEngine, ACTIVITY_FILTERS, activityFilterLabel } from "./activityStreamEngine";
import { ActivityCard } from "./components/ActivityCard";

/** Days shown at first and added by each "Show older". */
const PAGE_DAYS = 10;

const ActivityPage = () => {
  const [dayLimit, setDayLimit] = useState(PAGE_DAYS);
  const { groupedActivity, filter, setFilter, isLoading, isError, retry } =
    useActivityStreamEngine();

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex justify-center py-12" data-testid="loader">
          <Loader2 className="animate-spin text-brand" size={32} />
        </div>
      );
    }
    if (isError) {
      return <LoadError what="your activity" onRetry={retry} />;
    }
    if (groupedActivity.length === 0) {
      return (
        <EmptyState icon={Receipt} title="No activity found">
          {filter === "ALL"
            ? "Expenses and payments from all your groups will show up here."
            : "Nothing of this kind yet. Try showing everything."}
        </EmptyState>
      );
    }
    return (
      <div className="space-y-6">
        {groupedActivity.slice(0, dayLimit).map((bucket) => (
          <section key={bucket.label}>
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">{bucket.label}</h2>
            <Card className="py-0">
              <ul className="divide-y divide-border">
                {bucket.items.map((view) => (
                  <ActivityCard key={view.key} view={view} />
                ))}
              </ul>
            </Card>
          </section>
        ))}
        {groupedActivity.length > dayLimit && (
          <Button variant="outline" onClick={() => setDayLimit(dayLimit + PAGE_DAYS)}>
            Show older
          </Button>
        )}
      </div>
    );
  };

  return (
    <DashboardLayout breadcrumbs={[{ label: "Activity" }]}>
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-foreground">Shared Activity</h1>
          <div role="group" aria-label="Show" className="flex gap-1.5">
            {ACTIVITY_FILTERS.map((option) => (
              <Button
                key={option}
                size="sm"
                variant={filter === option ? "secondary" : "ghost"}
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
              >
                {activityFilterLabel(option)}
              </Button>
            ))}
          </div>
        </div>
        {renderContent()}
      </div>
    </DashboardLayout>
  );
};

export default ActivityPage;
