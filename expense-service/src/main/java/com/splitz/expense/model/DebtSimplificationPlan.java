package com.splitz.expense.model;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** An in-memory settlement suggestion computed from current balances. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DebtSimplificationPlan {

  private Long groupId;

  private PlanStatus status;

  private int originalTransactionCount;

  private int simplifiedTransactionCount;

  private BigDecimal totalDebtVolume;

  @Builder.Default private Set<Long> optedOutUserIds = new HashSet<>();

  @Builder.Default private List<SimplifiedDebtTransaction> transactions = new ArrayList<>();

  public List<com.splitz.expense.dto.DebtDTO> toDebtDTOs() {
    if (transactions == null) {
      return java.util.Collections.emptyList();
    }
    List<com.splitz.expense.dto.DebtDTO> dtos = new ArrayList<>();
    for (SimplifiedDebtTransaction tx : transactions) {
      dtos.add(
          com.splitz.expense.dto.DebtDTO.builder()
              .from(tx.getFromUserId())
              .fromUsername(tx.getFromUsername())
              .to(tx.getToUserId())
              .toUsername(tx.getToUsername())
              .amount(tx.getAmount())
              .build());
    }
    return dtos;
  }
}
