package com.splitz.expense.repository;

/**
 * Composite key representing a directed transfer between userA (debtor/payer) and userB in a group.
 */
public record PairwiseTransferKey(Long groupId, Long userA, Long userB) {}
