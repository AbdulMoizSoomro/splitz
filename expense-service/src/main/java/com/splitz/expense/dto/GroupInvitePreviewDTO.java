package com.splitz.expense.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Everything the holder of an invite link learns before joining. It is served to signed-out
 * visitors, so it names the group and the inviter and nothing else: no amounts, no members.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupInvitePreviewDTO {
  private String groupName;

  /** Null when this service does not know the inviter's name. */
  private String invitedBy;

  /** Set only when the caller is in the group already, so they can be sent straight to it. */
  private Long joinedGroupId;
}
