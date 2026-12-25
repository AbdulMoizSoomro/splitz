package com.splitz.expense.service;

import com.splitz.expense.balance.FinancialLedgerEngine;
import com.splitz.expense.dto.AccountDeletionCheckDTO;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.SettlementStatus;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.PaymentRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Tells user-service whether an account may go (ADR 0009). Changes nothing itself. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AccountDeletionCheckService {

  private static final List<SettlementStatus> UNCONFIRMED =
      List.of(SettlementStatus.PENDING, SettlementStatus.MARKED_PAID);

  private final FinancialLedgerEngine financialLedgerEngine;
  private final PaymentRepository paymentRepository;
  private final GroupRepository groupRepository;

  /** Reports every obstacle at once, so that nobody clears one only to run into the next. */
  public AccountDeletionCheckDTO check(Long userId) {
    List<String> reasons = new ArrayList<>();
    if (financialLedgerEngine.hasOpenBalances(userId)) {
      reasons.add("There are open balances to settle.");
    }
    if (paymentRepository.existsForUserWithStatusIn(userId, UNCONFIRMED)) {
      reasons.add("There are payments waiting to be confirmed.");
    }
    List<Group> ownedGroups = groupRepository.findByCreatedByAndActiveTrueOrderByNameAsc(userId);
    if (!ownedGroups.isEmpty()) {
      reasons.add(
          ownedGroups.stream()
              .map(Group::getName)
              .collect(
                  Collectors.joining(", ", "Owned groups must be handed over or deleted: ", ".")));
    }
    return new AccountDeletionCheckDTO(reasons.isEmpty(), reasons);
  }
}
