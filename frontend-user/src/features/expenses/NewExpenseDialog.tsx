import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useMatch } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadError } from "@/components/load-error";
import { queryKeys } from "../../lib/queryKeys";
import { groupService } from "../groups/groupService";
import CreateGroupModal from "../groups/CreateGroupModal";
import ExpenseModal from "./ExpenseModal";

const LAST_GROUP_KEY = "splitz-last-expense-group";

/**
 * Records an expense from any page. Starts with the group whose page is open, or else the group
 * used last time, since most people are busy with one group at a time.
 */
export function NewExpenseDialog({ onClose }: { onClose: () => void }) {
  const openGroupId = Number(useMatch("/groups/:id")?.params.id);
  const { data: groups, isError, refetch } = useQuery({
    queryKey: queryKeys.groups(),
    queryFn: groupService.getGroups,
  });

  if (groups?.length) {
    const lastGroupId = Number(localStorage.getItem(LAST_GROUP_KEY));
    const group =
      groups.find((g) => g.id === openGroupId) ??
      groups.find((g) => g.id === lastGroupId) ??
      groups[0];
    return (
      <ExpenseModal
        isOpen
        onClose={onClose}
        group={group}
        groupChoices={groups}
        onSaved={(groupId) => localStorage.setItem(LAST_GROUP_KEY, String(groupId))}
      />
    );
  }

  // An expense needs a group. Once this one exists the list reloads and the form above takes over.
  if (groups) {
    return (
      <CreateGroupModal
        isOpen
        onClose={onClose}
        onCreated={() => {}}
        intro="Expenses belong to a group. Create one first, then add your expense."
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New expense</DialogTitle>
        </DialogHeader>
        {isError ? (
          <LoadError what="your groups" onRetry={() => void refetch()} />
        ) : (
          <Loader2 className="mx-auto my-6 animate-spin text-brand" aria-label="Loading your groups" />
        )}
      </DialogContent>
    </Dialog>
  );
}
