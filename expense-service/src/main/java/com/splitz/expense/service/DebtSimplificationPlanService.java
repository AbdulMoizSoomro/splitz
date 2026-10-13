package com.splitz.expense.service;

import com.splitz.expense.balance.FinancialLedgerEngine;
import com.splitz.expense.dto.DebtSimplificationPlanDTO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Adapter facade delegating Suggested Settlement Plan calculation to the deep {@link
 * FinancialLedgerEngine}.
 */
@Service
@RequiredArgsConstructor
public class DebtSimplificationPlanService {

  private final FinancialLedgerEngine financialLedgerEngine;

  @Transactional(readOnly = true)
  public DebtSimplificationPlanDTO computePlan(Long groupId) {
    return financialLedgerEngine.computeSimplificationPlan(groupId);
  }
}
