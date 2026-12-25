package com.splitz.expense.governance;

import com.splitz.expense.model.GroupRole;

/**
 * Who may do what in a group. A deleted group counts as not found in every rule here, so nothing
 * can be recorded in it once its members can no longer see it.
 */
public interface GroupGovernance {
  /**
   * Asserts that a user is a member of the group, or is a global admin. Throws
   * UnauthorizedException if not authorized.
   */
  void assertIsMember(Long groupId, Long userId);

  /**
   * Asserts that an acting user has authority to manage members in the group. Respects
   * allowMembersToManageMembers setting; owners and admins are exempt. Throws UnauthorizedException
   * if not authorized.
   */
  void assertCanManageMembers(Long groupId, Long actorUserId);

  /**
   * Asserts that an acting user may add someone to the group as an admin. Being allowed to manage
   * members is not enough: as with changing a role, only group admins (or global admins) can make
   * someone an admin. Throws UnauthorizedException if not authorized.
   */
  void assertCanAddAdmin(Long groupId, Long actorUserId);

  /**
   * Whether this user's own place in the group lets them manage members right now. Unlike {@link
   * #assertCanManageMembers}, the caller being a global admin does not count, because the question
   * can be about someone else: an invite link is checked against its creator while a visitor opens
   * it. Returns false when the group does not exist or was deleted.
   */
  boolean canManageMembers(Long groupId, Long userId);

  /**
   * Asserts that an acting user has authority to modify or delete an expense in the group. Respects
   * allowMembersToEditExpenses setting; admins and the payer/creator are exempt. Throws
   * UnauthorizedException if not authorized.
   */
  void assertCanEditExpense(Long groupId, Long actorUserId, Long expenseCreatorUserId);

  /**
   * Asserts that an acting user has authority to change a member's role in the group. Enforces that
   * only admins can change roles, only the owner can demote admins, and the owner's role cannot be
   * modified. Throws UnauthorizedException/IllegalArgumentException if not authorized.
   */
  void assertCanChangeRole(Long groupId, Long actorUserId, Long targetUserId, GroupRole newRole);

  /**
   * Asserts that an acting user may hand the group to another member. Only the owner may, and only
   * to a current member who does not own it already, so the group always has exactly one owner.
   * Throws UnauthorizedException/ResourceNotFoundException/IllegalArgumentException if not.
   */
  void assertCanTransferOwnership(Long groupId, Long actorUserId, Long newOwnerUserId);

  /**
   * Asserts that an acting user can remove a member or self-leave the group. Admins can remove
   * anyone but the owner; members can remove other members, but no admin, when
   * allowMembersToManageMembers is on. Enforces the Settled Membership Invariant (zero-balance, no
   * active settlements). Throws UnauthorizedException/IllegalStateException if invariants fail.
   */
  void assertCanRemoveMember(Long groupId, Long actorUserId, Long targetUserId);

  /**
   * Asserts that an acting user has authority to manage the group itself (e.g. update, delete).
   * Enforces that only group admins (or global admins) can perform these actions. Throws
   * UnauthorizedException if not authorized.
   */
  void assertCanManageGroup(Long groupId, Long actorUserId);

  /**
   * Asserts that an acting user may delete the group: they can manage it, nobody in it owes
   * anything and no payment is unconfirmed. Deleting an unsettled group would leave its debts in
   * everyone's totals with no group left to settle them in. Throws
   * UnauthorizedException/IllegalStateException if not.
   */
  void assertCanDeleteGroup(Long groupId, Long actorUserId);

  /**
   * Query checks if a user is a member of the group. Returns false when the group does not exist or
   * was deleted; repository failures are propagated rather than treated as an authorization result.
   */
  boolean isMember(Long groupId, Long userId);
}
