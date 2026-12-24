package com.splitz.expense.dto;

import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** A live invite link as the people who manage the group's members see it. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupInviteDTO {
  private Long createdBy;
  private Instant expiresAt;
}
