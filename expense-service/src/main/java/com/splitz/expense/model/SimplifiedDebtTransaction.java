package com.splitz.expense.model;

import java.math.BigDecimal;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A suggested transfer within a computed settlement plan. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SimplifiedDebtTransaction {

  private Long fromUserId;

  private String fromUsername;

  private Long toUserId;

  private String toUsername;

  private BigDecimal amount;

  private TransactionStatus status;
}
