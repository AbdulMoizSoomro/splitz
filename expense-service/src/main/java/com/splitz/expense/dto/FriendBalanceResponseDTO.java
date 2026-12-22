package com.splitz.expense.dto;

import java.math.BigDecimal;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FriendBalanceResponseDTO {

  private Long userId;
  private Long friendId;
  private BigDecimal netBalance;

  /** The part of {@code netBalance} that comes from direct payments rather than from a group. */
  private BigDecimal directBalance;

  private List<FriendGroupBalanceDTO> groupBalances;
}
