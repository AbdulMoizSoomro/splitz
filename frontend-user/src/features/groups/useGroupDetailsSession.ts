import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "../../store/authStore";
import { useGroupExpenses } from "./useGroupExpenses";
import { useGroupMembership } from "./useGroupMembership";
import { useGroupBalancesData } from "./useGroupBalancesData";

const TABS = ["expenses", "balances", "members", "activity"] as const;
export type TabType = (typeof TABS)[number];

export function useGroupDetailsSession() {
  const { id } = useParams<{ id: string }>();
  const groupId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuthStore();

  // The open tab lives in the URL, so reloading, sharing a link and going back all keep it.
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = TABS.find((tab) => tab === searchParams.get("tab")) ?? "expenses";
  const setActiveTab = (tab: TabType) =>
    setSearchParams(tab === "expenses" ? {} : { tab }, { replace: true });

  const membership = useGroupMembership(groupId, Number(user?.id));
  const expenses = useGroupExpenses(groupId);
  const balances = useGroupBalancesData(
    groupId,
    Number(user?.id),
    membership.group,
  );

  const isLoading = membership.isGroupLoading || membership.isFriendsLoading;

  return {
    id,
    groupId,
    navigate,
    user,
    group: membership.group,
    isLoading,
    isGroupError: membership.isGroupError,
    refetchGroup: membership.refetchGroup,
    isBalancesLoading: balances.isBalancesLoading,
    isBalancesError: balances.isBalancesError,
    settlements: balances.settlements,
    isSettlementsLoading: balances.isSettlementsLoading,
    isExpensesLoading: expenses.isExpensesLoading,
    isExpensesError: expenses.isExpensesError,
    refetchExpenses: expenses.refetchExpenses,
    expenses: expenses.expenses,
    sortedExpenses: expenses.sortedExpenses,
    categories: expenses.categories,
    memberNames: membership.memberNames,
    friends: membership.friends,
    balancesResponse: balances.balancesResponse,
    currentUserBalance: balances.currentUserBalance,
    governance: balances.governance,
    activeTab,
    setActiveTab,
    isLeaveModalOpen: membership.isLeaveModalOpen,
    setIsLeaveModalOpen: membership.setIsLeaveModalOpen,
    isSelfDemoteModalOpen: membership.isSelfDemoteModalOpen,
    setIsSelfDemoteModalOpen: membership.setIsSelfDemoteModalOpen,
    isAddMemberModalOpen: membership.isAddMemberModalOpen,
    setIsAddMemberModalOpen: membership.setIsAddMemberModalOpen,
    isExpenseModalOpen: expenses.isExpenseModalOpen,
    setIsExpenseModalOpen: expenses.setIsExpenseModalOpen,
    editingExpense: expenses.editingExpense,
    setEditingExpense: expenses.setEditingExpense,
    isDeleteModalOpen: expenses.isDeleteModalOpen,
    setIsDeleteModalOpen: expenses.setIsDeleteModalOpen,
    expenseToDelete: expenses.expenseToDelete,
    setExpenseToDelete: expenses.setExpenseToDelete,
    handleAddExpense: expenses.handleAddExpense,
    handleEditExpense: expenses.handleEditExpense,
    handleDeleteExpenseClick: expenses.handleDeleteExpenseClick,
    confirmDeleteExpense: expenses.confirmDeleteExpense,
    pendingAction: membership.pendingAction,
    setPendingAction: membership.setPendingAction,
    membersRemoved: membership.membersRemoved,
    handleRoleUpdate: membership.handleRoleUpdate,
    confirmSelfDemote: membership.confirmSelfDemote,
    leaveMutation: membership.leaveMutation,
    transferMutation: membership.transferMutation,
    removeMemberMutation: membership.removeMemberMutation,
    deleteGroupMutation: membership.deleteGroupMutation,
    updateRoleMutation: membership.updateRoleMutation,
    updateGroupMutation: membership.updateGroupMutation,
    deleteExpenseMutation: expenses.deleteExpenseMutation,
  };
}

export type GroupDetailsSession = ReturnType<typeof useGroupDetailsSession>;
