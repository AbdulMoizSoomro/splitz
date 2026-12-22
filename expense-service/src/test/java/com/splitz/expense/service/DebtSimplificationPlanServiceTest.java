package com.splitz.expense.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.splitz.expense.balance.FinancialLedgerEngine;
import com.splitz.expense.dto.DebtSimplificationPlanDTO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DebtSimplificationPlanServiceTest {

  private FinancialLedgerEngine financialLedgerEngine;
  private DebtSimplificationPlanService planService;

  private static final Long GROUP_ID = 10L;

  @BeforeEach
  void setUp() {
    financialLedgerEngine = mock(FinancialLedgerEngine.class);
    planService = new DebtSimplificationPlanService(financialLedgerEngine);
  }

  @Test
  @DisplayName("computePlan delegates directly to the deep FinancialLedgerEngine")
  void delegatesToFinancialLedgerEngine() {
    DebtSimplificationPlanDTO expected =
        DebtSimplificationPlanDTO.builder()
            .groupId(GROUP_ID)
            .simplificationEnabled(true)
            .scope("INTRA_GROUP")
            .build();
    when(financialLedgerEngine.computeSimplificationPlan(GROUP_ID)).thenReturn(expected);

    DebtSimplificationPlanDTO result = planService.computePlan(GROUP_ID);

    assertThat(result).isSameAs(expected);
    verify(financialLedgerEngine).computeSimplificationPlan(GROUP_ID);
  }
}
