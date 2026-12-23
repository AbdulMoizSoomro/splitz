import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GroupDetailsSession } from "../useGroupDetailsSession";

const WHAT_LEAVING_MEANS =
  "You will no longer be able to see its expenses or add new ones.";

/** Leaving a group. An owner picks who takes it over, or deletes it when nobody else is left. */
export function LeaveGroupDialog({ session }: { session: GroupDetailsSession }) {
  const {
    group,
    user,
    governance,
    memberNames,
    isBalancesLoading,
    isSettlementsLoading,
    leaveMutation,
    setIsLeaveModalOpen,
    setPendingAction,
  } = session;
  const [newOwnerId, setNewOwnerId] = useState("");

  const isChecking = isBalancesLoading || isSettlementsLoading;
  const { canLeave, leaveReason, ownerAlternative } = governance;
  const hasToTransfer = !isChecking && ownerAlternative === "TRANSFER";
  const hasToDelete = !isChecking && ownerAlternative === "DELETE";
  const nameOf = (userId: number) => memberNames[userId] ?? `User ${userId}`;
  const successors = (group?.members ?? []).filter((m) => m.userId !== Number(user?.id));
  const close = () => setIsLeaveModalOpen(false);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Leave Group</DialogTitle>
          {canLeave && !isChecking && (
            <DialogDescription>
              Are you sure you want to leave this group? {WHAT_LEAVING_MEANS}
            </DialogDescription>
          )}
          {(hasToTransfer || hasToDelete) && (
            <DialogDescription>
              {leaveReason} {hasToTransfer && WHAT_LEAVING_MEANS}
            </DialogDescription>
          )}
        </DialogHeader>

        {isChecking && (
          <div className="flex justify-center py-4">
            <Loader2 className="animate-spin text-brand" size={24} />
          </div>
        )}
        {!isChecking && !canLeave && !ownerAlternative && (
          <p className="rounded-lg bg-negative/10 p-3 text-sm text-negative">{leaveReason}</p>
        )}
        {hasToTransfer && (
          <Field>
            <FieldLabel htmlFor="new-owner">New owner</FieldLabel>
            <Select value={newOwnerId} onValueChange={(value) => setNewOwnerId(value ?? "")}>
              <SelectTrigger id="new-owner" className="w-full">
                <SelectValue>
                  {newOwnerId ? nameOf(Number(newOwnerId)) : "Choose a member"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {successors.map((member) => (
                  <SelectItem key={member.userId} value={member.userId.toString()}>
                    {nameOf(member.userId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={close} disabled={leaveMutation.isPending}>
            Cancel
          </Button>
          {hasToDelete ? (
            <Button
              variant="destructive"
              onClick={() => {
                close();
                setPendingAction({ type: "DELETE" });
              }}
            >
              Delete group
            </Button>
          ) : (
            <Button
              variant="destructive"
              onClick={() =>
                leaveMutation.mutate(hasToTransfer ? Number(newOwnerId) : undefined)
              }
              disabled={
                leaveMutation.isPending || isChecking || !(hasToTransfer ? newOwnerId : canLeave)
              }
            >
              {leaveMutation.isPending
                ? "Leaving..."
                : hasToTransfer
                  ? "Transfer and leave"
                  : "Leave Group"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
