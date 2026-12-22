package com.splitz.expense.repository;

import java.math.BigDecimal;

/**
 * Projection interface for directed financial transfers/splits between two users within a group.
 */
public interface PairwiseDirectedAggregate {

  Long getGroupId();

  Long getUserA();

  Long getUserB();

  BigDecimal getAmount();
}
