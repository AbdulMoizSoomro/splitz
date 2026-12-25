package com.splitz.expense.dto;

import java.util.List;

/**
 * Whether an account can be deleted without leaving a debt or a group behind.
 *
 * @param reasons what has to be done first, as sentences to show; empty if deletable
 */
public record AccountDeletionCheckDTO(boolean deletable, List<String> reasons) {}
