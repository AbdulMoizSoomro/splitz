package com.splitz.expense.controller;

import com.splitz.expense.dto.CreatedGroupInviteDTO;
import com.splitz.expense.dto.GroupDTO;
import com.splitz.expense.dto.GroupInviteDTO;
import com.splitz.expense.dto.GroupInvitePreviewDTO;
import com.splitz.expense.service.GroupInviteService;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@Tag(name = "Invite links", description = "Links that let people join a group by themselves")
public class GroupInviteController {

  private final GroupInviteService inviteService;
  private final SharedSecurityAuthorizer splitzAuthorizer;

  @PostMapping("/groups/{groupId}/invites")
  @PreAuthorize("@security.canManageMembers(#groupId)")
  @Operation(
      summary = "Create an invite link",
      description =
          "Returns a token that works for seven days and for any number of people. It is shown only"
              + " in this response. Links created earlier keep working")
  public ResponseEntity<CreatedGroupInviteDTO> createInvite(@PathVariable("groupId") Long groupId) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(inviteService.createInvite(groupId, splitzAuthorizer.getCurrentUserId()));
  }

  @GetMapping("/groups/{groupId}/invites")
  @PreAuthorize("@security.canManageMembers(#groupId)")
  @Operation(
      summary = "List the group's live invite links",
      description = "Returns who created each link that still works and when it expires")
  public ResponseEntity<List<GroupInviteDTO>> getLiveInvites(
      @PathVariable("groupId") Long groupId) {
    return ResponseEntity.ok(inviteService.getLiveInvites(groupId));
  }

  @DeleteMapping("/groups/{groupId}/invites")
  @PreAuthorize("@security.canManageMembers(#groupId)")
  @Operation(
      summary = "Turn off the group's invite links",
      description = "Every link created so far stops working at once")
  public ResponseEntity<Void> revokeInvites(@PathVariable("groupId") Long groupId) {
    inviteService.revokeInvites(groupId, splitzAuthorizer.getCurrentUserId());
    return ResponseEntity.noContent().build();
  }

  /** Open to signed-out visitors, together with the matching rule in {@code SecurityConfig}. */
  @GetMapping("/invites/{token}")
  @PreAuthorize("permitAll()")
  @SecurityRequirements
  @Operation(
      summary = "See what an invite link leads to",
      description =
          "Public. Returns the group's name and who sent the invite. 404 for an unknown link, 410"
              + " for one that no longer works")
  public ResponseEntity<GroupInvitePreviewDTO> previewInvite(@PathVariable("token") String token) {
    return ResponseEntity.ok(
        inviteService.previewInvite(token, splitzAuthorizer.resolveCurrentUserId().orElse(null)));
  }

  @PostMapping("/invites/{token}/accept")
  @PreAuthorize("isAuthenticated()")
  @Operation(
      summary = "Join a group through an invite link",
      description =
          "Adds the caller as a regular member. Someone who is already in the group gets the group"
              + " back unchanged")
  public ResponseEntity<GroupDTO> acceptInvite(@PathVariable("token") String token) {
    return ResponseEntity.ok(
        inviteService.acceptInvite(token, splitzAuthorizer.getCurrentUserId()));
  }
}
