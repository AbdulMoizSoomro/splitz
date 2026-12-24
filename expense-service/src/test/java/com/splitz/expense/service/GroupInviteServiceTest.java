package com.splitz.expense.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.AddMemberRequest;
import com.splitz.expense.dto.CreatedGroupInviteDTO;
import com.splitz.expense.dto.GroupDTO;
import com.splitz.expense.dto.GroupInviteDTO;
import com.splitz.expense.dto.GroupInvitePreviewDTO;
import com.splitz.expense.dto.UserResponse;
import com.splitz.expense.exception.InactiveInviteException;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.exception.UnauthorizedException;
import com.splitz.expense.governance.GroupGovernance;
import com.splitz.expense.mapper.GroupMapper;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupInvite;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.ReplicatedUser;
import com.splitz.expense.repository.GroupInviteRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.ReplicatedUserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;

@ExtendWith(MockitoExtension.class)
class GroupInviteServiceTest {

  private static final long GROUP = 10L;
  private static final long INVITER = 1L;
  private static final long VISITOR = 2L;
  private static final String TOKEN = "the-token-from-the-link";

  @Mock private GroupInviteRepository inviteRepository;
  @Mock private GroupRepository groupRepository;
  @Mock private ReplicatedUserRepository replicatedUserRepository;
  @Mock private GroupGovernance groupGovernance;
  @Mock private MembershipService membershipService;
  @Mock private GroupMapper groupMapper;
  @Mock private UserClient userClient;
  @Mock private PlatformTransactionManager transactionManager;

  @InjectMocks private GroupInviteService inviteService;

  private Group group;
  private GroupInvite invite;

  /** A live link: each test then breaks the one thing it is about. */
  @BeforeEach
  void setUp() {
    group = Group.builder().id(GROUP).name("Flat 12").createdBy(INVITER).active(true).build();
    invite =
        GroupInvite.builder()
            .groupId(GROUP)
            .createdBy(INVITER)
            .expiresAt(Instant.now().plusSeconds(60))
            .build();
    lenient().when(groupRepository.findById(GROUP)).thenReturn(Optional.of(group));
    lenient().when(groupRepository.findByIdWithLock(GROUP)).thenReturn(Optional.of(group));
    lenient().when(groupGovernance.canManageMembers(GROUP, INVITER)).thenReturn(true);
    lenient().when(userClient.getUserById(VISITOR)).thenReturn(Optional.of(new UserResponse()));
    lenient().when(inviteRepository.findByTokenHash(anyString())).thenReturn(Optional.of(invite));
    lenient()
        .when(inviteRepository.findGroupIdByTokenHash(anyString()))
        .thenReturn(Optional.of(GROUP));
  }

  // --- Creating ---

  @Test
  void createInvite_returnsATokenAndStoresOnlyItsHash() {
    CreatedGroupInviteDTO created = inviteService.createInvite(GROUP, INVITER);

    ArgumentCaptor<GroupInvite> saved = ArgumentCaptor.forClass(GroupInvite.class);
    verify(inviteRepository).save(saved.capture());
    assertThat(created.getToken()).matches("[A-Za-z0-9_-]{43}");
    assertThat(saved.getValue().getTokenHash()).matches("[0-9a-f]{64}");
    assertThat(saved.getValue().getGroupId()).isEqualTo(GROUP);
    assertThat(saved.getValue().getCreatedBy()).isEqualTo(INVITER);

    // The link that was handed out is the one that will be found again.
    inviteService.previewInvite(created.getToken(), null);
    verify(inviteRepository).findByTokenHash(saved.getValue().getTokenHash());
  }

  @Test
  void createInvite_givesEveryLinkItsOwnTokenAndSevenDays() {
    Instant before = Instant.now();

    CreatedGroupInviteDTO first = inviteService.createInvite(GROUP, INVITER);
    CreatedGroupInviteDTO second = inviteService.createInvite(GROUP, INVITER);

    assertThat(first.getToken()).isNotEqualTo(second.getToken());
    assertThat(first.getExpiresAt())
        .isBetween(before.plus(Duration.ofDays(7)), Instant.now().plus(Duration.ofDays(7)));
  }

  @Test
  void createInvite_learnsTheInvitersNameWhileTheyAreSignedIn() {
    inviteService.createInvite(GROUP, INVITER);

    verify(userClient).getUserById(INVITER);
  }

  @Test
  void createInvite_refusesSomeoneWhoseLinkCouldNeverWork() {
    // A global admin outside the group gets past the endpoint's own check.
    when(groupGovernance.canManageMembers(GROUP, 99L)).thenReturn(false);

    assertThatThrownBy(() -> inviteService.createInvite(GROUP, 99L))
        .isInstanceOf(UnauthorizedException.class);
    verify(inviteRepository, never()).save(any());
  }

  @Test
  void createInvite_refusesADeletedGroup() {
    group.setActive(false);

    assertThatThrownBy(() -> inviteService.createInvite(GROUP, INVITER))
        .isInstanceOf(ResourceNotFoundException.class);
    verify(inviteRepository, never()).save(any());
  }

  // --- Which links work ---

  static Stream<Arguments> deadLinks() {
    return Stream.of(
        Arguments.of("expired", change(t -> t.invite.setExpiresAt(Instant.now().minusMillis(1)))),
        Arguments.of("turned off", change(t -> t.invite.setRevokedAt(Instant.now()))),
        Arguments.of("deleted group", change(t -> t.group.setActive(false))),
        Arguments.of(
            "creator left or may no longer add members",
            change(
                t -> when(t.groupGovernance.canManageMembers(GROUP, INVITER)).thenReturn(false))));
  }

  private static Consumer<GroupInviteServiceTest> change(Consumer<GroupInviteServiceTest> change) {
    return change;
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("deadLinks")
  void aDeadLinkShowsNothingAndLetsNobodyIn(String why, Consumer<GroupInviteServiceTest> kill) {
    kill.accept(this);

    assertThatThrownBy(() -> inviteService.previewInvite(TOKEN, null))
        .isInstanceOf(InactiveInviteException.class);
    assertThatThrownBy(() -> inviteService.previewInvite(TOKEN, VISITOR))
        .isInstanceOf(InactiveInviteException.class);
    assertThatThrownBy(() -> inviteService.acceptInvite(TOKEN, VISITOR))
        .isInstanceOf(InactiveInviteException.class);
    verifyNoInteractions(membershipService);
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("deadLinks")
  void aDeadLinkIsNotListedAsLive(String why, Consumer<GroupInviteServiceTest> kill) {
    lenient()
        .when(
            inviteRepository.findByGroupIdAndRevokedAtIsNullAndExpiresAtAfterOrderByExpiresAtDesc(
                any(), any()))
        .thenReturn(List.of(invite));
    assertThat(inviteService.getLiveInvites(GROUP))
        .containsExactly(new GroupInviteDTO(INVITER, invite.getExpiresAt()));

    kill.accept(this);

    assertThat(inviteService.getLiveInvites(GROUP)).isEmpty();
  }

  @Test
  void anUnknownLinkIsNotFound() {
    when(inviteRepository.findByTokenHash(anyString())).thenReturn(Optional.empty());
    when(inviteRepository.findGroupIdByTokenHash(anyString())).thenReturn(Optional.empty());

    assertThatThrownBy(() -> inviteService.previewInvite("wrong", null))
        .isInstanceOf(ResourceNotFoundException.class)
        .hasMessage("Invite link not found");
    assertThatThrownBy(() -> inviteService.acceptInvite("wrong", VISITOR))
        .isInstanceOf(ResourceNotFoundException.class);
    verifyNoInteractions(membershipService);
  }

  // --- Previewing ---

  @Test
  void previewInvite_namesTheGroupAndTheInviter() {
    knownAs("Maya Lindqvist", "maya");

    GroupInvitePreviewDTO preview = inviteService.previewInvite(TOKEN, null);

    assertThat(preview).isEqualTo(new GroupInvitePreviewDTO("Flat 12", "Maya Lindqvist", null));
  }

  @Test
  void previewInvite_fallsBackToTheUsernameAndThenToNoName() {
    knownAs(" ", "maya");
    assertThat(inviteService.previewInvite(TOKEN, null).getInvitedBy()).isEqualTo("maya");

    when(replicatedUserRepository.findById(INVITER)).thenReturn(Optional.empty());
    assertThat(inviteService.previewInvite(TOKEN, null).getInvitedBy()).isNull();
  }

  @Test
  void previewInvite_tellsOnlyAMemberWhereTheGroupIs() {
    when(groupGovernance.isMember(GROUP, VISITOR)).thenReturn(false);
    assertThat(inviteService.previewInvite(TOKEN, VISITOR).getJoinedGroupId()).isNull();

    when(groupGovernance.isMember(GROUP, VISITOR)).thenReturn(true);
    assertThat(inviteService.previewInvite(TOKEN, VISITOR).getJoinedGroupId()).isEqualTo(GROUP);
  }

  // --- Accepting ---

  @Test
  void acceptInvite_isTheInviterAddingTheVisitorAsARegularMember() {
    GroupDTO joined = GroupDTO.builder().id(GROUP).build();
    ArgumentCaptor<AddMemberRequest> request = ArgumentCaptor.forClass(AddMemberRequest.class);
    when(membershipService.addMember(any(), request.capture(), any())).thenReturn(joined);

    assertThat(inviteService.acceptInvite(TOKEN, VISITOR)).isSameAs(joined);

    verify(membershipService).addMember(GROUP, request.getValue(), INVITER);
    assertThat(request.getValue().getUserId()).isEqualTo(VISITOR);
    assertThat(request.getValue().getRole()).isEqualTo(GroupRole.MEMBER);
  }

  @Test
  void acceptInvite_letsAMemberThroughUnchangedEvenByAnOldLink() {
    invite.setExpiresAt(Instant.now().minusSeconds(60));
    invite.setRevokedAt(Instant.now().minusSeconds(30));
    GroupDTO unchanged = GroupDTO.builder().id(GROUP).build();
    when(groupGovernance.isMember(GROUP, VISITOR)).thenReturn(true);
    when(groupMapper.toDTO(group)).thenReturn(unchanged);

    assertThat(inviteService.acceptInvite(TOKEN, VISITOR)).isSameAs(unchanged);
    assertThat(inviteService.previewInvite(TOKEN, VISITOR).getJoinedGroupId()).isEqualTo(GROUP);

    verifyNoInteractions(membershipService);
  }

  @Test
  void aDeletedGroupIsClosedToItsMembersToo() {
    group.setActive(false);
    lenient().when(groupGovernance.isMember(GROUP, VISITOR)).thenReturn(true);

    assertThatThrownBy(() -> inviteService.previewInvite(TOKEN, VISITOR))
        .isInstanceOf(InactiveInviteException.class);
    assertThatThrownBy(() -> inviteService.acceptInvite(TOKEN, VISITOR))
        .isInstanceOf(InactiveInviteException.class);
  }

  private void knownAs(String fullName, String username) {
    when(replicatedUserRepository.findById(INVITER))
        .thenReturn(
            Optional.of(
                ReplicatedUser.builder()
                    .userId(INVITER)
                    .fullName(fullName)
                    .username(username)
                    .build()));
  }
}
