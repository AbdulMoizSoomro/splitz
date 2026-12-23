import DashboardLayout from "../../components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Loader2, UsersRound } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { LoadError } from "@/components/load-error";
import { useMediaQuery } from "@/hooks/use-media-query";
import GroupBalances from "../balances/GroupBalances";
import GroupActivity from "./GroupActivity";
import { useGroupDetailsSession, type TabType } from "./useGroupDetailsSession";
import { GroupHeader } from "./components/GroupHeader";
import { GroupExpensesTab } from "./components/GroupExpensesTab";
import { GroupMembersTab } from "./components/GroupMembersTab";
import { GroupModals } from "./components/GroupModals";

const GroupDetails = () => {
  const session = useGroupDetailsSession();
  // Wide screens show the activity log beside the tabs; on narrow ones it becomes a tab of its own.
  const hasSidePanel = useMediaQuery("(min-width: 1024px)");
  const {
    navigate,
    group,
    isLoading,
    isGroupError,
    refetchGroup,
    isBalancesLoading,
    isBalancesError,
    currentUserBalance,
    user,
    sortedExpenses,
    isExpensesLoading,
    isExpensesError,
    refetchExpenses,
    categories,
    memberNames,
    friends,
    balancesResponse,
    governance,
    setActiveTab,
    handleAddExpense,
    handleEditExpense,
    handleDeleteExpenseClick,
    handleRoleUpdate,
    updateRoleMutation,
    updateGroupMutation,
    setIsAddMemberModalOpen,
    setIsLeaveModalOpen,
    setPendingAction,
    membersRemoved,
  } = session;

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-brand" size={32} />
        </div>
      </DashboardLayout>
    );
  }

  if (isGroupError) {
    return (
      <DashboardLayout breadcrumbs={[{ label: "Groups", href: "/groups" }, { label: "Group" }]}>
        <LoadError what="this group" onRetry={() => void refetchGroup()} />
      </DashboardLayout>
    );
  }

  if (!group) {
    return (
      <DashboardLayout breadcrumbs={[{ label: "Groups", href: "/groups" }, { label: "Not found" }]}>
        <EmptyState
          icon={UsersRound}
          title="Group not found"
          action={<Button onClick={() => navigate("/groups")}>Back to groups</Button>}
        >
          It may have been deleted, or you are not a member of it.
        </EmptyState>
      </DashboardLayout>
    );
  }

  const activeTab =
    hasSidePanel && session.activeTab === "activity" ? "expenses" : session.activeTab;
  const activity = <GroupActivity groupId={session.groupId} />;

  return (
    <DashboardLayout
      breadcrumbs={[
        { label: "Groups", href: "/groups" },
        { label: group.name },
      ]}
    >
      {/* Signals that this route's lazy chunk has loaded and its content is interactive. */}
      <div data-testid="group-details" hidden />
      <div className="space-y-4">
        <GroupHeader
          group={group}
          isBalancesLoading={isBalancesLoading}
          isBalancesError={isBalancesError}
          currentUserBalance={currentUserBalance}
          onAddExpense={handleAddExpense}
          onViewBalances={activeTab === "balances" ? undefined : () => setActiveTab("balances")}
        />

        <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as TabType)}>
          <TabsList
            variant="line"
            className="w-full justify-start gap-0 border-b border-border p-0 group-data-horizontal/tabs:h-11 sm:gap-2"
          >
            {[
              { value: "expenses", label: "Expenses" },
              { value: "balances", label: "Balances" },
              { value: "members", label: "Members" },
              ...(hasSidePanel ? [] : [{ value: "activity", label: "Activity" }]),
            ].map(({ value, label }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-full rounded-none px-3 after:bg-brand group-data-horizontal/tabs:after:bottom-[-1px] data-active:text-brand sm:flex-none sm:px-4 dark:data-active:text-brand"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="grid gap-8 pt-3 lg:grid-cols-[minmax(0,1fr)_17rem]">
            <div className="min-w-0">
              <GroupExpensesTab
                groupId={session.groupId}
                sortedExpenses={sortedExpenses}
                isExpensesLoading={isExpensesLoading}
                isExpensesError={isExpensesError}
                onRetry={() => void refetchExpenses()}
                categories={categories}
                memberNames={memberNames}
                userId={Number(user?.id)}
                governance={governance}
                onAddExpense={handleAddExpense}
                onEditExpense={handleEditExpense}
                onDeleteExpense={handleDeleteExpenseClick}
              />

              <TabsContent value="balances">
                <GroupBalances groupId={session.groupId} memberNames={memberNames} />
              </TabsContent>

              <GroupMembersTab
                group={group}
                userId={Number(user?.id)}
                memberNames={memberNames}
                friends={friends}
                balancesResponse={balancesResponse}
                isBalancesLoading={isBalancesLoading}
                governance={governance}
                onOpenAddMemberModal={() => setIsAddMemberModalOpen(true)}
                onRoleUpdate={handleRoleUpdate}
                onOpenLeaveModal={() => setIsLeaveModalOpen(true)}
                onRequestAction={setPendingAction}
                membersRemoved={membersRemoved}
                updateRoleMutationPending={updateRoleMutation.isPending}
                updateGroupMutation={updateGroupMutation}
              />

              {!hasSidePanel && <TabsContent value="activity">{activity}</TabsContent>}
            </div>

            {hasSidePanel && (
              <aside aria-labelledby="group-activity-heading">
                <h2 id="group-activity-heading" className="mb-3 text-base font-semibold">
                  Shared Activity
                </h2>
                {activity}
              </aside>
            )}
          </div>
        </Tabs>
      </div>

      <GroupModals session={session} />
    </DashboardLayout>
  );
};

export default GroupDetails;
