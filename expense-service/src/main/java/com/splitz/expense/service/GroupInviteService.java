package com.splitz.expense.service;

import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.AddMemberRequest;
import com.splitz.expense.dto.CreatedGroupInviteDTO;
import com.splitz.expense.dto.GroupDTO;
import com.splitz.expense.dto.GroupInviteDTO;
import com.splitz.expense.dto.GroupInvitePreviewDTO;
import com.splitz.expense.exception.InactiveInviteException;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.exception.UnauthorizedException;
import com.splitz.expense.governance.GroupGovernance;
import com.splitz.expense.mapper.GroupMapper;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupInvite;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.repository.GroupInviteRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.ReplicatedUserRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

/**
 * Owns invite links: who may create one, when it stops working, and what its holder can learn from
 * it (ADR 0008).
 *
 * <p>Membership itself stays with {@link MembershipService} (ADR 0002). Accepting a link is the
 * link's creator adding the person who opened it, so every rule about adding members applies to
 * links too, and a link is never worth more than its creator's own authority.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class GroupInviteService {

  static final Duration LIFETIME = Duration.ofDays(7);

  private static final int TOKEN_BYTES = 32;
  private static final SecureRandom RANDOM = new SecureRandom();

  private final GroupInviteRepository inviteRepository;
  private final GroupRepository groupRepository;
  private final ReplicatedUserRepository replicatedUserRepository;
  private final GroupGovernance groupGovernance;
  private final MembershipService membershipService;
  private final GroupMapper groupMapper;
  private final UserClient userClient;
  private final PlatformTransactionManager transactionManager;

  @Transactional(propagation = Propagation.SUPPORTS)
  public CreatedGroupInviteDTO createInvite(Long groupId, Long userId) {
    // Makes sure the inviter's name is known here. A signed-out visitor has no token with which
    // user-service could be asked for it later.
    userClient.getUserById(userId);
    return inTransaction(() -> saveInvite(groupId, userId));
  }

  private CreatedGroupInviteDTO saveInvite(Long groupId, Long userId) {
    if (!lockGroup(groupId).isActive()) {
      throw new ResourceNotFoundException("Group not found");
    }
    // A global admin passes the endpoint's check without being in the group. Their link would rest
    // on a membership that does not exist and never work, so refuse it instead of handing it out.
    if (!groupGovernance.canManageMembers(groupId, userId)) {
      throw new UnauthorizedException("Only people in this group can invite others to it");
    }
    String token = newToken();
    Instant expiresAt = Instant.now().plus(LIFETIME);
    inviteRepository.save(
        GroupInvite.builder()
            .groupId(groupId)
            .tokenHash(hash(token))
            .createdBy(userId)
            .expiresAt(expiresAt)
            .build());
    return CreatedGroupInviteDTO.builder().token(token).expiresAt(expiresAt).build();
  }

  @Transactional(readOnly = true)
  public List<GroupInviteDTO> getLiveInvites(Long groupId) {
    Group group = getGroup(groupId);
    return inviteRepository
        .findByGroupIdAndRevokedAtIsNullAndExpiresAtAfterOrderByExpiresAtDesc(
            groupId, Instant.now())
        .stream()
        .filter(invite -> isLive(invite, group))
        .map(
            invite ->
                GroupInviteDTO.builder()
                    .createdBy(invite.getCreatedBy())
                    .expiresAt(invite.getExpiresAt())
                    .build())
        .toList();
  }

  public void revokeInvites(Long groupId, Long userId) {
    lockGroup(groupId);
    groupGovernance.assertCanManageMembers(groupId, userId);
    inviteRepository.revokeAll(groupId, Instant.now());
  }

  /** {@code viewerId} is null for a visitor who is not signed in. */
  @Transactional(readOnly = true)
  public GroupInvitePreviewDTO previewInvite(String token, @Nullable Long viewerId) {
    GroupInvite invite = found(inviteRepository.findByTokenHash(hash(token)));
    Group group = getGroup(invite.getGroupId());
    boolean joined = viewerId != null && isMemberOf(group, viewerId);
    if (!joined) {
      requireLive(invite, group);
    }
    return GroupInvitePreviewDTO.builder()
        .groupName(group.getName())
        .invitedBy(displayName(invite.getCreatedBy()))
        .joinedGroupId(joined ? group.getId() : null)
        .build();
  }

  /**
   * Joins the group behind the link. Someone who is in it already is simply let through, even by a
   * link that has since expired: people reopen the message with the link to get back to the group.
   *
   * <p>Locks the group before it looks at the link or the members. Deleting the group, removing
   * someone, changing who may add members and turning links off all take the same lock, so none of
   * them can happen between the checks here and the visitor becoming a member.
   *
   * <p>Every change to the group's money waits for that lock too, so user-service must not be asked
   * about the visitor while it is held. Someone who has just registered may not be known here yet;
   * looking them up first keeps a local copy, which is what adding them then finds.
   */
  @Transactional(propagation = Propagation.SUPPORTS)
  public GroupDTO acceptInvite(String token, Long userId) {
    String tokenHash = hash(token);
    Long groupId = found(inviteRepository.findGroupIdByTokenHash(tokenHash));
    // Members do not need the lookup, so a link still leads them back while user-service is down.
    if (!groupGovernance.isMember(groupId, userId) && userClient.getUserById(userId).isEmpty()) {
      throw new ResourceNotFoundException("User not found with id: " + userId);
    }
    return inTransaction(() -> join(groupId, tokenHash, userId));
  }

  private GroupDTO join(Long groupId, String tokenHash, Long userId) {
    Group group = lockGroup(groupId);
    GroupInvite invite = found(inviteRepository.findByTokenHash(tokenHash));
    if (isMemberOf(group, userId)) {
      return groupMapper.toDTO(group);
    }
    requireLive(invite, group);

    AddMemberRequest request = new AddMemberRequest();
    request.setUserId(userId);
    request.setRole(GroupRole.MEMBER);
    return membershipService.addMember(group.getId(), request, invite.getCreatedBy());
  }

  /**
   * Starts the transaction only after user-service has been asked. The local copy of the user is
   * then already committed, so two requests that both saved one, or the registration event arriving
   * meanwhile, cannot make this change fail.
   */
  private <T> T inTransaction(Supplier<T> change) {
    return new TransactionTemplate(transactionManager).execute(status -> change.get());
  }

  private static <T> T found(Optional<T> invite) {
    return invite.orElseThrow(() -> new ResourceNotFoundException("Invite link not found"));
  }

  private Group getGroup(Long groupId) {
    return groupRepository
        .findById(groupId)
        .orElseThrow(() -> new ResourceNotFoundException("Group not found"));
  }

  private Group lockGroup(Long groupId) {
    return groupRepository
        .findByIdWithLock(groupId)
        .orElseThrow(() -> new ResourceNotFoundException("Group not found"));
  }

  private boolean isMemberOf(Group group, Long userId) {
    return group.isActive() && groupGovernance.isMember(group.getId(), userId);
  }

  private void requireLive(GroupInvite invite, Group group) {
    if (!isLive(invite, group)) {
      throw new InactiveInviteException("This invite link has expired or was turned off");
    }
  }

  /** The one rule for whether a link works, so a preview cannot promise what joining refuses. */
  private boolean isLive(GroupInvite invite, Group group) {
    return invite.getRevokedAt() == null
        && Instant.now().isBefore(invite.getExpiresAt())
        && group.isActive()
        && groupGovernance.canManageMembers(group.getId(), invite.getCreatedBy());
  }

  private String displayName(Long userId) {
    return replicatedUserRepository
        .findById(userId)
        .map(
            user ->
                StringUtils.hasText(user.getFullName()) ? user.getFullName() : user.getUsername())
        .orElse(null);
  }

  private static String newToken() {
    byte[] bytes = new byte[TOKEN_BYTES];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  /**
   * A plain SHA-256 is enough here, unlike for passwords: the token is 256 random bits, so there is
   * nothing to guess, and an unsalted hash is what lets the invite be looked up by it.
   */
  private static String hash(String token) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("Every Java platform provides SHA-256", e);
    }
  }
}
