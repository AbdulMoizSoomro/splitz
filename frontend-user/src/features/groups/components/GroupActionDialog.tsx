import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { balanceInGroup } from "../../balances/ledger";
import { canDeleteGroup, type InvariantResult } from "../membershipGating";
import type { Group } from "../../../types/group";
import type { GroupDetailsSession } from "../useGroupDetailsSession";
import type { PendingGroupAction } from "../useGroupMembership";

interface GroupActionDialogProps {
  session: GroupDetailsSession;
  group: Group;
  action: PendingGroupAction;
}

/** Asks before a change to the group, or says what has to happen before it is possible. */
export function GroupActionDialog({ session, group, action }: GroupActionDialogProps) {
  const {
    governance,
    memberNames,
    balancesResponse,
    settlements,
    isBalancesLoading,
    isSettlementsLoading,
    transferMutation,
    removeMemberMutation,
    deleteGroupMutation,
    setPendingAction,
  } = session;
  const nameOf = (userId: number) => memberNames[userId] ?? `User ${userId}`;
  const close = () => setPendingAction(null);

  /** Judges an action that needs a settled ledger; without the figures it must not go ahead. */
  const onceSettled = (
    judge: (
      ledger: NonNullable<typeof balancesResponse>,
      payments: NonNullable<typeof settlements>,
    ) => InvariantResult,
  ): InvariantResult =>
    balancesResponse && settlements
      ? judge(balancesResponse, settlements)
      : { allowed: false, reason: "The balances of this group could not be loaded. Try again later." };

  const describe = () => {
    if (action.type === "TRANSFER") {
      const name = nameOf(action.userId);
      return {
        title: `Make ${name} the owner?`,
        text: `${name} will control the group's settings and can delete it. You stay in the group as an admin, and only ${name} can hand it back.`,
        label: "Make owner",
        verdict: { allowed: true } as InvariantResult,
        needsLedger: false,
        destructive: false,
        isPending: transferMutation.isPending,
        confirm: () => transferMutation.mutate(action.userId),
      };
    }
    if (action.type === "REMOVE") {
      const name = nameOf(action.userId);
      const role = group.members.find((m) => m.userId === action.userId)?.role ?? "MEMBER";
      return {
        title: `Remove ${name}?`,
        text: `${name} will no longer see this group or be part of new expenses. Past expenses stay as they are. Invite links sent so far stop working.`,
        label: "Remove",
        verdict: onceSettled((ledger, payments) =>
          governance.canRemoveMember(
            action.userId,
            role,
            balanceInGroup(ledger.balances, action.userId),
            payments,
          ),
        ),
        needsLedger: true,
        destructive: true,
        isPending: removeMemberMutation.isPending,
        confirm: () => removeMemberMutation.mutate(action.userId),
      };
    }
    return {
      title: `Delete ${group.name}?`,
      text: "The group closes for everyone and this cannot be undone. Its expenses stay in each person's activity.",
      label: "Delete group",
      verdict: onceSettled((ledger, payments) =>
        canDeleteGroup({
          balances: ledger.balances,
          debts: ledger.simplifiedDebts,
          settlements: payments,
        }),
      ),
      needsLedger: true,
      destructive: true,
      isPending: deleteGroupMutation.isPending,
      confirm: () => deleteGroupMutation.mutate(),
    };
  };

  const { title, text, label, verdict, needsLedger, destructive, isPending, confirm } = describe();
  const isChecking = needsLedger && (isBalancesLoading || isSettlementsLoading);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 text-xl leading-7 font-semibold break-words">
            {title}
          </DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        {isChecking ? (
          <div className="flex justify-center py-2">
            <Loader2 className="animate-spin text-brand" size={24} />
          </div>
        ) : (
          !verdict.allowed && (
            <p className="rounded-lg bg-negative/10 p-3 text-sm text-negative">{verdict.reason}</p>
          )
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={close} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
            disabled={isPending || isChecking || !verdict.allowed}
          >
            {isPending && <Loader2 className="animate-spin" aria-hidden />}
            {label}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
