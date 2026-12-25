package com.splitz.expense.governance;

import com.splitz.expense.balance.FinancialLedgerEngine;
import com.splitz.expense.dto.GroupBalanceResponseDTO;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.exception.UnauthorizedException;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.SettlementStatus;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.PaymentRepository;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import java.math.BigDecimal;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Deep GroupGovernanceEngine module that encapsulates identity resolution from
 * SharedSecurityAuthorizer, domain role permissions, and financial invariants (Settled Membership,
 * Ownership, Peer Authority, Group Governance Settings).
 */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class DefaultGroupGovernanceEngine implements GroupGovernance {

  private static final List<SettlementStatus> UNCONFIRMED =
      List.of(SettlementStatus.PENDING, SettlementStatus.MARKED_PAID);

  private final GroupRepository groupRepository;
  private final GroupMemberRepository groupMemberRepository;
  private final PaymentRepository paymentRepository;
  private final FinancialLedgerEngine financialLedgerEngine;
  private final SharedSecurityAuthorizer splitzAuthorizer;

  @Override
  public void assertIsMember(Long groupId, Long userId) {
    getActiveGroup(groupId);
    if (splitzAuthorizer.isAdmin()) {
      return;
    }
    boolean isMember = groupMemberRepository.existsByGroupIdAndUserId(groupId, userId);
    if (!isMember) {
      throw new UnauthorizedException("You are not a member of this group");
    }
  }

  @Override
  public void assertCanManageMembers(Long groupId, Long actorUserId) {
    Group group = getActiveGroup(groupId);
    if (splitzAuthorizer.isAdmin()) {
      return;
    }
    GroupMember member =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, actorUserId)
            .orElseThrow(() -> new UnauthorizedException("You are not a member of this group"));

    if (!mayManageMembers(group, member)) {
      throw new UnauthorizedException("You do not have permission to manage members in this group");
    }
  }

  @Override
  public void assertCanAddAdmin(Long groupId, Long actorUserId) {
    getActiveGroup(groupId);
    if (splitzAuthorizer.isAdmin()) {
      return;
    }
    GroupMember member =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, actorUserId)
            .orElseThrow(() -> new UnauthorizedException("You are not a member of this group"));

    if (member.getRole() != GroupRole.ADMIN) {
      throw new UnauthorizedException("Only admins can add another admin");
    }
  }

  @Override
  public boolean canManageMembers(Long groupId, Long userId) {
    return groupRepository
        .findById(groupId)
        .filter(Group::isActive)
        .flatMap(
            group ->
                groupMemberRepository
                    .findByGroupIdAndUserId(groupId, userId)
                    .map(member -> mayManageMembers(group, member)))
        .orElse(false);
  }

  private static boolean mayManageMembers(Group group, GroupMember member) {
    return member.getRole() == GroupRole.ADMIN
        || member.getUserId().equals(group.getCreatedBy())
        || group.isAllowMembersToManageMembers();
  }

  @Override
  public void assertCanEditExpense(Long groupId, Long actorUserId, Long expenseCreatorUserId) {
    Group group = getActiveGroup(groupId);
    if (splitzAuthorizer.isAdmin()) {
      return;
    }
    GroupMember member =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, actorUserId)
            .orElseThrow(() -> new UnauthorizedException("You are not a member of this group"));

    if (actorUserId.equals(expenseCreatorUserId)) {
      return;
    }

    if (member.getRole() == GroupRole.ADMIN || actorUserId.equals(group.getCreatedBy())) {
      return;
    }

    if (!group.isAllowMembersToEditExpenses()) {
      throw new UnauthorizedException("You do not have permission to edit expenses in this group");
    }
  }

  @Override
  public void assertCanChangeRole(
      Long groupId, Long actorUserId, Long targetUserId, GroupRole newRole) {
    Group group = getActiveGroup(groupId);

    GroupMember targetMember =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, targetUserId)
            .orElseThrow(() -> new ResourceNotFoundException("Member not found in this group"));

    if (targetUserId.equals(group.getCreatedBy())) {
      throw new UnauthorizedException("The group owner role cannot be modified");
    }

    if (splitzAuthorizer.isAdmin()) {
      return;
    }

    GroupMember actorMember =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, actorUserId)
            .orElseThrow(() -> new UnauthorizedException("You are not a member of this group"));

    if (actorMember.getRole() != GroupRole.ADMIN) {
      throw new UnauthorizedException("Only admins can perform this action");
    }

    if (targetMember.getRole() == GroupRole.ADMIN
        && newRole == GroupRole.MEMBER
        && !actorUserId.equals(group.getCreatedBy())) {
      throw new UnauthorizedException("Only the group owner can demote another admin");
    }
  }

  @Override
  public void assertCanTransferOwnership(Long groupId, Long actorUserId, Long newOwnerUserId) {
    Group group = getActiveGroup(groupId);

    if (!splitzAuthorizer.isAdmin() && !actorUserId.equals(group.getCreatedBy())) {
      throw new UnauthorizedException("Only the group owner can transfer ownership");
    }

    if (newOwnerUserId.equals(group.getCreatedBy())) {
      throw new IllegalArgumentException("This member already owns the group");
    }

    if (!groupMemberRepository.existsByGroupIdAndUserId(groupId, newOwnerUserId)) {
      throw new ResourceNotFoundException("Member not found in this group");
    }
  }

  @Override
  public void assertCanRemoveMember(Long groupId, Long actorUserId, Long targetUserId) {
    Group group = getActiveGroup(groupId);

    // Target protection: The target must be a member
    GroupMember targetMember =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, targetUserId)
            .orElseThrow(() -> new ResourceNotFoundException("Member not found in this group"));

    // Owner protection
    if (targetUserId.equals(group.getCreatedBy())) {
      throw new UnauthorizedException("The group owner cannot be removed from the group");
    }

    // Bypass check for Global Admin
    if (!splitzAuthorizer.isAdmin()) {
      // Actor membership check
      GroupMember actorMember =
          groupMemberRepository
              .findByGroupIdAndUserId(groupId, actorUserId)
              .orElseThrow(() -> new UnauthorizedException("You are not a member of this group"));

      if (!actorUserId.equals(targetUserId) && actorMember.getRole() != GroupRole.ADMIN) {
        if (targetMember.getRole() == GroupRole.ADMIN) {
          throw new UnauthorizedException("Only admins can remove another admin");
        }
        if (!group.isAllowMembersToManageMembers()) {
          throw new UnauthorizedException(
              "You do not have permission to manage members in this group");
        }
      }
    }

    // Settled Membership Invariant check
    BigDecimal balance = financialLedgerEngine.calculateUserBalanceInGroup(targetUserId, groupId);
    if (balance != null && balance.compareTo(BigDecimal.ZERO) != 0) {
      throw new IllegalStateException("Cannot remove member with non-zero balance");
    }

    if (paymentRepository.hasActivePaymentsInGroup(targetUserId, groupId, UNCONFIRMED)) {
      throw new IllegalStateException("Cannot remove member with active settlements");
    }
  }

  @Override
  public void assertCanManageGroup(Long groupId, Long actorUserId) {
    if (splitzAuthorizer.isAdmin()) {
      getActiveGroup(groupId);
      return;
    }
    getActiveGroup(groupId);
    GroupMember member =
        groupMemberRepository
            .findByGroupIdAndUserId(groupId, actorUserId)
            .orElseThrow(() -> new UnauthorizedException("You are not a member of this group"));

    if (member.getRole() != GroupRole.ADMIN) {
      throw new UnauthorizedException("Only admins can perform this action");
    }
  }

  @Override
  public void assertCanDeleteGroup(Long groupId, Long actorUserId) {
    assertCanManageGroup(groupId, actorUserId);

    // Judged on what the group's own balances show. Net balances alone would miss a circle of debts
    // that cancels out on paper but that the group keeps apart, because it does not simplify debts
    // or because someone in it opted out.
    GroupBalanceResponseDTO ledger = financialLedgerEngine.getGroupBalances(groupId);
    boolean settled =
        ledger.getSimplifiedDebts().isEmpty()
            && ledger.getBalances().stream()
                .allMatch(member -> member.getBalance().compareTo(BigDecimal.ZERO) == 0);
    if (!settled) {
      throw new IllegalStateException("Cannot delete a group with open balances");
    }

    // A payment marked as paid already counts in the balances, but nobody has confirmed that the
    // money arrived.
    if (paymentRepository.existsByGroupIdAndStatusIn(groupId, UNCONFIRMED)) {
      throw new IllegalStateException("Cannot delete a group with unconfirmed payments");
    }
  }

  @Override
  public boolean isMember(Long groupId, Long userId) {
    if (!groupRepository.existsByIdAndActiveTrue(groupId)) {
      return false;
    }
    return groupMemberRepository.existsByGroupIdAndUserId(groupId, userId);
  }

  private Group getActiveGroup(Long groupId) {
    return groupRepository
        .findById(groupId)
        .filter(Group::isActive)
        .orElseThrow(() -> new ResourceNotFoundException("Group not found"));
  }
}
