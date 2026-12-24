import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { groupService } from "./groupService";
import { friendService } from "../users/friendService";
import { useDisplayNames } from "../../hooks/useDisplayName";
import { queryKeys } from "../../lib/queryKeys";
import { refusalReason } from "../../lib/errors";
import { toast } from "sonner";
import type { Group } from "../../types/group";

/** A change to the group that is waiting for the user to confirm it. */
export type PendingGroupAction =
  | { type: "TRANSFER" | "REMOVE"; userId: number }
  | { type: "DELETE" };

export function useGroupMembership(groupId: number, currentUserId?: number) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isSelfDemoteModalOpen, setIsSelfDemoteModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingGroupAction | null>(null);
  const [membersRemoved, setMembersRemoved] = useState(0);

  const {
    data: loadedGroup,
    isLoading: isGroupLoading,
    error: groupError,
    refetch: refetchGroup,
  } = useQuery({
    queryKey: queryKeys.group(groupId),
    queryFn: () => groupService.getGroup(groupId),
    enabled: !!groupId,
  });

  // A 403 or 404 is an answer: there is no such group for this user. It also overrules the copy that
  // was loaded before the group was deleted or the user removed.
  const isGone =
    axios.isAxiosError(groupError) && [403, 404].includes(groupError.response?.status ?? 0);
  const group = isGone ? undefined : loadedGroup;

  const { data: friends, isLoading: isFriendsLoading } = useQuery({
    queryKey: queryKeys.friends(Number(currentUserId)),
    queryFn: () => friendService.getFriends(Number(currentUserId)),
    enabled: !!currentUserId,
  });

  const memberIds = useMemo(
    () => group?.members.map((m) => m.userId) ?? [],
    [group],
  );
  const memberNames = useDisplayNames(memberIds);

  const nameOf = (userId: number) => memberNames[userId] ?? `User ${userId}`;

  const refreshGroup = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.group(groupId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.groups() });
  };

  /** Which links work depends on who may add members, and removing someone turns all of them off. */
  const refreshInvites = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.groupInvites(groupId) });

  /** After a refusal: what the screen allowed was out of date, so load what the rules go by. */
  const refreshRules = () => {
    refreshGroup();
    queryClient.invalidateQueries({ queryKey: queryKeys.groupBalances(groupId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.groupSettlements(groupId) });
  };

  const goToGroups = (message: string) => {
    queryClient.invalidateQueries({ queryKey: queryKeys.groups() });
    toast.success(message);
    navigate("/groups");
  };

  const transferOwnership = async (newOwnerId: number) => {
    const updated = await groupService.transferOwnership(groupId, newOwnerId);
    queryClient.setQueryData(queryKeys.group(groupId), updated);
  };

  /** Leaves the group. An owner names who takes it over, which happens first. */
  const leaveMutation = useMutation({
    mutationFn: async (newOwnerId?: number) => {
      if (newOwnerId) await transferOwnership(newOwnerId);
      await groupService.removeMember(groupId, Number(currentUserId));
    },
    onSuccess: () => goToGroups("Left group successfully"),
    onError: (error, newOwnerId) => {
      const reason = refusalReason(error, "Please try again.");
      const handedOver =
        newOwnerId &&
        queryClient.getQueryData<Group>(queryKeys.group(groupId))?.createdBy === newOwnerId;
      toast.error(
        handedOver
          ? `${nameOf(newOwnerId)} owns the group now, but you could not leave it`
          : "Failed to leave group",
        { description: reason },
      );
      refreshRules();
    },
  });

  const transferMutation = useMutation({
    mutationFn: transferOwnership,
    onSuccess: (_, newOwnerId) => {
      refreshGroup();
      toast.success(`${nameOf(newOwnerId)} is now the owner`);
      setPendingAction(null);
    },
    onError: (error) => {
      toast.error(refusalReason(error, "Ownership was not transferred. Please try again."));
      refreshRules();
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: number) => groupService.removeMember(groupId, userId),
    onSuccess: (_, userId) => {
      refreshRules();
      refreshInvites();
      setMembersRemoved((count) => count + 1);
      toast.success(`${nameOf(userId)} was removed from the group`);
      setPendingAction(null);
    },
    onError: (error) => {
      toast.error(refusalReason(error, "The member was not removed. Please try again."));
      refreshRules();
    },
  });

  const deleteGroupMutation = useMutation({
    mutationFn: () => groupService.deleteGroup(groupId),
    onSuccess: () => goToGroups("Group deleted"),
    onError: (error) => {
      toast.error(refusalReason(error, "The group was not deleted. Please try again."));
      refreshRules();
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({
      userId,
      role,
    }: {
      userId: number;
      role: "ADMIN" | "MEMBER";
    }) => groupService.updateMemberRole(groupId, userId, role),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.group(groupId) });
      refreshInvites();
      toast.success("Role updated successfully");
      if (
        variables.userId === Number(currentUserId) &&
        variables.role === "MEMBER"
      ) {
        setIsSelfDemoteModalOpen(false);
      }
    },
    onError: (error) => {
      toast.error(refusalReason(error, "Failed to update role"));
      setIsSelfDemoteModalOpen(false);
    },
  });

  const updateGroupMutation = useMutation({
    mutationFn: (data: Partial<Group>) =>
      groupService.updateGroup(groupId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.group(groupId) });
      refreshInvites();
      toast.success("Group settings updated");
    },
    onError: () => {
      toast.error("Failed to update group settings");
    },
  });

  const handleRoleUpdate = (userId: number, newRole: "ADMIN" | "MEMBER") => {
    if (userId === Number(currentUserId) && newRole === "MEMBER") {
      setIsSelfDemoteModalOpen(true);
      return;
    }
    updateRoleMutation.mutate({ userId, role: newRole });
  };

  const confirmSelfDemote = () => {
    updateRoleMutation.mutate({
      userId: Number(currentUserId),
      role: "MEMBER",
    });
  };

  return {
    group,
    isGroupLoading,
    isGroupError: !group && !!groupError && !isGone,
    refetchGroup,
    friends,
    isFriendsLoading,
    memberNames,
    isLeaveModalOpen,
    setIsLeaveModalOpen,
    isSelfDemoteModalOpen,
    setIsSelfDemoteModalOpen,
    isAddMemberModalOpen,
    setIsAddMemberModalOpen,
    pendingAction,
    setPendingAction,
    membersRemoved,
    handleRoleUpdate,
    confirmSelfDemote,
    leaveMutation,
    transferMutation,
    removeMemberMutation,
    deleteGroupMutation,
    updateRoleMutation,
    updateGroupMutation,
  };
}
