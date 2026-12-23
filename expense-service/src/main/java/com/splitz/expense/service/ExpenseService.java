package com.splitz.expense.service;

import com.splitz.expense.activity.ExpenseActivityLogEngine;
import com.splitz.expense.activity.SplitChange;
import com.splitz.expense.calculator.ExpenseSplitEngine;
import com.splitz.expense.dto.CreateExpenseRequest;
import com.splitz.expense.dto.ExpenseDTO;
import com.splitz.expense.dto.SplitRequest;
import com.splitz.expense.dto.UpdateExpenseRequest;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.governance.GroupGovernance;
import com.splitz.expense.mapper.ExpenseMapper;
import com.splitz.expense.model.Category;
import com.splitz.expense.model.Expense;
import com.splitz.expense.model.ExpenseSplit;
import com.splitz.expense.model.Group;
import com.splitz.expense.repository.CategoryRepository;
import com.splitz.expense.repository.ExpenseRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ExpenseService {

  private final ExpenseRepository expenseRepository;
  private final GroupRepository groupRepository;
  private final GroupMemberRepository groupMemberRepository;
  private final CategoryRepository categoryRepository;
  private final ExpenseMapper expenseMapper;
  private final ExpenseSplitEngine expenseSplitEngine;
  private final SharedSecurityAuthorizer splitzAuthorizer;
  private final GroupGovernance groupGovernance;
  private final ExpenseActivityLogEngine expenseActivityLogEngine;

  @Transactional
  public ExpenseDTO createExpense(Long groupId, CreateExpenseRequest request, Long currentUserId) {
    groupRepository.lockForMoneyChange(List.of(groupId));
    groupGovernance.assertIsMember(groupId, currentUserId);
    Group group =
        groupRepository
            .findById(groupId)
            .orElseThrow(
                () -> new ResourceNotFoundException("Group not found with id: " + groupId));

    if (!groupMemberRepository.existsByGroupIdAndUserId(groupId, request.getPaidBy())) {
      throw new IllegalArgumentException("Payer must be a member of the group");
    }
    assertCanShare(groupId, request.getSplits(), Set.of());

    Category category = findCategory(request.getCategoryId());

    Expense expense =
        Expense.builder()
            .group(group)
            .description(request.getDescription())
            .amount(request.getAmount())
            .currency(request.getCurrency())
            .paidBy(request.getPaidBy())
            .category(category)
            .expenseDate(request.getExpenseDate())
            .notes(request.getNotes())
            .receiptUrl(request.getReceiptUrl())
            .build();

    List<ExpenseSplit> splits =
        expenseSplitEngine.applyInitialSplits(expense, request.getSplits(), request.getSplitType());
    expense.setSplits(splits);

    Expense savedExpense = expenseRepository.save(expense);
    expenseActivityLogEngine.recordCreated(savedExpense, currentUserId);

    return expenseMapper.toDTO(savedExpense);
  }

  @Transactional(readOnly = true)
  public ExpenseDTO getExpense(Long id, Long currentUserId) {
    Expense expense = findExpense(id);

    groupGovernance.assertIsMember(expense.getGroup().getId(), currentUserId);

    return expenseMapper.toDTO(expense);
  }

  @Transactional(readOnly = true)
  public List<ExpenseDTO> getExpensesByGroup(Long groupId, Long currentUserId) {
    groupGovernance.assertIsMember(groupId, currentUserId);
    if (!groupRepository.existsById(groupId)) {
      throw new ResourceNotFoundException("Group not found with id: " + groupId);
    }
    return expenseRepository.findByGroupId(groupId).stream()
        .map(expenseMapper::toDTO)
        .collect(Collectors.toList());
  }

  @Transactional(readOnly = true)
  public List<ExpenseDTO> getExpensesByGroupIds(List<Long> groupIds, Long currentUserId) {
    if (!splitzAuthorizer.isAdmin()) {
      List<Long> userGroupIds =
          groupMemberRepository.findByUserId(currentUserId).stream()
              .map(gm -> gm.getGroup().getId())
              .toList();

      if (!userGroupIds.containsAll(groupIds)) {
        throw new com.splitz.expense.exception.UnauthorizedException(
            "You are not authorized to view expenses for one or more of the requested groups");
      }
    }

    if (groupIds.isEmpty()) {
      return java.util.Collections.emptyList();
    }

    return expenseRepository.findByGroupIdIn(groupIds).stream()
        .map(expenseMapper::toDTO)
        .collect(Collectors.toList());
  }

  @Transactional
  public ExpenseDTO updateExpense(Long id, UpdateExpenseRequest request, Long currentUserId) {
    Expense expense = findExpenseForChange(id);

    checkAuthorization(expense, currentUserId);

    SplitChange splitChange =
        request.getSplits() != null && !request.getSplits().isEmpty()
            ? SplitChange.MODIFIED
            : request.getAmount() != null ? SplitChange.RECALCULATED : SplitChange.NONE;

    Category resolvedCategory = null;
    if (request.getCategoryId() != null
        && (expense.getCategory() == null
            || !request.getCategoryId().equals(expense.getCategory().getId()))) {
      resolvedCategory = findCategory(request.getCategoryId());
    }

    Expense oldExpenseCopy =
        Expense.builder()
            .id(expense.getId())
            .group(expense.getGroup())
            .description(expense.getDescription())
            .amount(expense.getAmount())
            .currency(expense.getCurrency())
            .paidBy(expense.getPaidBy())
            .category(expense.getCategory())
            .expenseDate(expense.getExpenseDate())
            .notes(expense.getNotes())
            .receiptUrl(expense.getReceiptUrl())
            .build();

    if (request.getPaidBy() != null && !request.getPaidBy().equals(expense.getPaidBy())) {
      if (!groupMemberRepository.existsByGroupIdAndUserId(
          expense.getGroup().getId(), request.getPaidBy())) {
        throw new IllegalArgumentException("Payer must be a member of the group");
      }
      expense.setPaidBy(request.getPaidBy());
    }
    assertCanShare(
        expense.getGroup().getId(),
        request.getSplits(),
        expense.getSplits().stream().map(ExpenseSplit::getUserId).collect(Collectors.toSet()));
    if (resolvedCategory != null) {
      expense.setCategory(resolvedCategory);
    }
    expenseMapper.updateDetails(request, expense);

    expenseSplitEngine.reconcileSplits(
        expense, splitChange, request.getSplits(), request.getSplitType());

    expense.setLastModifiedBy(currentUserId);

    Expense savedExpense = expenseRepository.save(expense);
    expenseActivityLogEngine.recordUpdated(
        oldExpenseCopy, savedExpense, splitChange, currentUserId);

    return expenseMapper.toDTO(savedExpense);
  }

  @Transactional
  public void deleteExpense(Long id, Long currentUserId) {
    Expense expense = findExpenseForChange(id);

    checkAuthorization(expense, currentUserId);

    expenseActivityLogEngine.recordDeleted(expense, currentUserId);
    expenseRepository.delete(expense);
  }

  /**
   * Nobody may be given a share after leaving: they could no longer see or settle it in the group.
   * Someone who is already on the expense may stay on it, so that old expenses remain editable.
   */
  private void assertCanShare(
      Long groupId, List<SplitRequest> splits, Set<Long> userIdsAlreadySharing) {
    if (splits == null) {
      return;
    }
    for (SplitRequest split : splits) {
      if (!userIdsAlreadySharing.contains(split.getUserId())
          && !groupMemberRepository.existsByGroupIdAndUserId(groupId, split.getUserId())) {
        throw new IllegalArgumentException(
            "Everyone who shares the expense must be a member of the group");
      }
    }
  }

  /** Loads the expense only once its group is locked, so that the copy is not outdated. */
  private Expense findExpenseForChange(Long id) {
    expenseRepository
        .findGroupIdById(id)
        .ifPresent(groupId -> groupRepository.lockForMoneyChange(List.of(groupId)));
    return findExpense(id);
  }

  private Expense findExpense(Long id) {
    return expenseRepository
        .findById(id)
        .orElseThrow(() -> new ResourceNotFoundException("Expense not found with id: " + id));
  }

  private Category findCategory(Long id) {
    if (id == null) {
      return null;
    }
    return categoryRepository
        .findById(id)
        .orElseThrow(() -> new ResourceNotFoundException("Category not found with id: " + id));
  }

  private void checkAuthorization(Expense expense, Long currentUserId) {
    groupGovernance.assertCanEditExpense(
        expense.getGroup().getId(), currentUserId, expense.getPaidBy());
  }
}
