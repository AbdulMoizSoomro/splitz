package com.splitz.expense.dto;

import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** The only response that ever carries an invite's token. The server keeps just a hash of it. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreatedGroupInviteDTO {
  private String token;
  private Instant expiresAt;
}
