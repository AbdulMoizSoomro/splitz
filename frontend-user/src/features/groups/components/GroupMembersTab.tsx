import { Link } from "react-router-dom";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { TabsContent } from "@/components/ui/tabs";
import { UserPlus, MoreVertical, LogOut, Trash2 } from "lucide-react";
import { PersonAvatar } from "@/components/person-avatar";
import { InviteLinkCard } from "./InviteLinkCard";
import { formatMoney } from "../../../lib/money";
import type { Group } from "../../../types/group";
import type { GroupGovernance } from "../membershipGating";
import type { PendingGroupAction } from "../useGroupMembership";
import type { User } from "../../../types/user";
import type { GroupBalanceResponse } from "../../../types/group";
import type { UseMutationResult } from "@tanstack/react-query";

interface GroupMembersTabProps {
  group: Group;
  userId?: number;
  memberNames: Record<number, string>;
  friends?: User[];
  balancesResponse?: GroupBalanceResponse;
  isBalancesLoading: boolean;
  governance: GroupGovernance;
  onOpenAddMemberModal: () => void;
  onRoleUpdate: (userId: number, role: "ADMIN" | "MEMBER") => void;
  onOpenLeaveModal: () => void;
  onRequestAction: (action: PendingGroupAction) => void;
  /** How many people this user has removed since opening the page. */
  membersRemoved: number;
  updateRoleMutationPending: boolean;
  updateGroupMutation: UseMutationResult<
    Group,
    Error,
    Partial<Group>
  >;
}

export function GroupMembersTab({
  group,
  userId,
  memberNames,
  friends,
  balancesResponse,
  isBalancesLoading,
  governance,
  onOpenAddMemberModal,
  onRoleUpdate,
  onOpenLeaveModal,
  onRequestAction,
  membersRemoved,
  updateRoleMutationPending,
  updateGroupMutation,
}: GroupMembersTabProps) {
  const currentUserRole = governance.currentUserRole;
  const members = [...group.members].sort(
    (a, b) =>
      Number(b.userId === userId) - Number(a.userId === userId) ||
      (memberNames[a.userId] ?? "").localeCompare(memberNames[b.userId] ?? ""),
  );

  return (
    <TabsContent
      value="members"
      className="space-y-6"
    >
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-semibold">
            {group.members.length === 1 ? "1 member" : `${group.members.length} members`}
          </CardTitle>
          {governance.canManageMembers && (
            <Button
              variant="outline"
              size="sm"
              aria-label="Add member"
              onClick={onOpenAddMemberModal}
            >
              <UserPlus aria-hidden />
              Add
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-border">
            {members.map((member) => {
              const displayName =
                memberNames[member.userId] ?? `User ${member.userId}`;

              const [roleLabel, roleVariant] =
                member.userId === group.createdBy
                  ? (["Owner", "owner"] as const)
                  : member.role === "ADMIN"
                    ? (["Admin", "admin"] as const)
                    : (["Member", "member"] as const);

              const isCurrentUser = member.userId === userId;
              // Judged on authority alone. Whether they are settled up is for the dialog to explain.
              const canRemove =
                !isCurrentUser && governance.canRemoveMember(member.userId, member.role).allowed;
              const canManageRole = governance.canManageRoleFor(member.userId);
              const isFriend = friends?.some((f) => f.id === member.userId);
              const isTempFriend = !isCurrentUser && friends && !isFriend;

              const debtToMember = balancesResponse?.simplifiedDebts.find(
                (d) => d.from === userId && d.to === member.userId,
              );
              const debtFromMember = balancesResponse?.simplifiedDebts.find(
                (d) => d.to === userId && d.from === member.userId,
              );

              const memberInfoContent = (
                <>
                  <PersonAvatar name={displayName} />
                  <div className="flex flex-col text-left">
                    <span className="text-sm font-medium text-foreground group-hover:underline">
                      {displayName}
                    </span>
                    {!isCurrentUser && (
                      <span className="text-sm">
                        {isBalancesLoading ? (
                          <span className="text-muted-foreground font-normal animate-pulse">
                            loading balance...
                          </span>
                        ) : debtToMember ? (
                          <span className="font-medium text-negative">
                            you owe {formatMoney(debtToMember.amount)}
                          </span>
                        ) : debtFromMember ? (
                          <span className="font-medium text-positive">
                            owes you {formatMoney(debtFromMember.amount)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground font-normal">
                            settled up
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </>
              );

              return (
                <div
                  key={member.userId}
                  className="flex items-center justify-between py-3 first:pt-0 last:pb-0"
                >
                  {isCurrentUser ? (
                    <div className="flex items-center gap-3">
                      {memberInfoContent}
                    </div>
                  ) : (
                    <Link
                      to={`/friends/${member.userId}`}
                      className="group flex items-center gap-3"
                    >
                      {memberInfoContent}
                    </Link>
                  )}
                  <div className="flex items-center gap-2">
                    {isTempFriend && (
                      <Badge variant="temp">Temp Friend</Badge>
                    )}
                    <Badge variant={roleVariant}>{roleLabel}</Badge>

                    {(canManageRole || canRemove) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:size-10"
                          aria-label={`Manage ${displayName}`}
                        >
                          <MoreVertical size={16} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {governance.canTransferOwnershipTo(member.userId) && (
                            <DropdownMenuItem
                              onClick={() =>
                                onRequestAction({ type: "TRANSFER", userId: member.userId })
                              }
                            >
                              Make owner
                            </DropdownMenuItem>
                          )}
                          {member.role === "ADMIN" &&
                            governance.canDemoteMember(member.userId) && (
                              <DropdownMenuItem
                                disabled={updateRoleMutationPending}
                                onClick={() =>
                                  onRoleUpdate(member.userId, "MEMBER")
                                }
                              >
                                Demote to Member
                              </DropdownMenuItem>
                            )}
                          {member.role === "MEMBER" &&
                            governance.canPromoteMember(member.userId) && (
                              <DropdownMenuItem
                                disabled={updateRoleMutationPending}
                                onClick={() =>
                                  onRoleUpdate(member.userId, "ADMIN")
                                }
                              >
                                Promote to Admin
                              </DropdownMenuItem>
                            )}
                          {canRemove && (
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() =>
                                onRequestAction({ type: "REMOVE", userId: member.userId })
                              }
                            >
                              Remove from group
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Removing someone turns the group's links off, so a link still on screen has to go too. */}
      {governance.canManageMembers && <InviteLinkCard key={membersRemoved} groupId={group.id} />}

      {currentUserRole === "OWNER" && (
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">Group Settings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">
                    Manage members
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Everyone can add and remove people
                  </span>
                </div>
                <Switch
                  checked={group.allowMembersToManageMembers}
                  onCheckedChange={(checked) =>
                    updateGroupMutation.mutate({
                      allowMembersToManageMembers: checked,
                    })
                  }
                  disabled={updateGroupMutation.isPending}
                  aria-label="Toggle allow members to manage members"
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">
                    Collaborative editing
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Everyone can edit and delete any expense
                  </span>
                </div>
                <Switch
                  checked={group.allowMembersToEditExpenses}
                  onCheckedChange={(checked) =>
                    updateGroupMutation.mutate({
                      allowMembersToEditExpenses: checked,
                    })
                  }
                  disabled={updateGroupMutation.isPending}
                  aria-label="Toggle allow members to edit expenses"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-3">
        <Button variant="destructive" onClick={onOpenLeaveModal}>
          <LogOut aria-hidden />
          <span>Leave Group</span>
        </Button>
        {currentUserRole === "OWNER" && (
          <Button variant="destructive" onClick={() => onRequestAction({ type: "DELETE" })}>
            <Trash2 aria-hidden />
            <span>Delete group</span>
          </Button>
        )}
      </div>
    </TabsContent>
  );
}
