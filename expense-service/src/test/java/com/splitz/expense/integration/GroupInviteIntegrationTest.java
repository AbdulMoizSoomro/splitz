package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.UserResponse;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupInvite;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.ReplicatedUser;
import com.splitz.expense.repository.GroupInviteRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.ReplicatedUserRepository;
import com.splitz.security.JwtUtil;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;

/** Invite links through HTTP, security and the database together (ADR 0008). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GroupInviteIntegrationTest {

  private static final long OWNER = 9_200_001L;
  private static final long MEMBER = 9_200_002L;
  private static final long VISITOR = 9_200_003L;
  private static final long OTHER_VISITOR = 9_200_004L;
  private static final long PLATFORM_ADMIN = 9_200_005L;

  @Autowired private MockMvc mockMvc;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private GroupInviteRepository inviteRepository;
  @Autowired private ReplicatedUserRepository replicatedUserRepository;
  @Autowired private PlatformTransactionManager transactionManager;

  @MockBean private UserClient userClient;

  private Group group;

  @BeforeEach
  void setUp() {
    when(userClient.existsById(anyLong())).thenReturn(true);
    when(userClient.getUserById(anyLong())).thenReturn(Optional.of(new UserResponse()));
    replicatedUserRepository.save(
        ReplicatedUser.builder()
            .userId(OWNER)
            .username("maya")
            .fullName("Maya Lindqvist")
            .email("maya@example.com")
            .updatedAt(Instant.now())
            .build());
    group = Group.builder().name("Flat 12").createdBy(OWNER).active(true).build();
    group.addMember(GroupMember.builder().userId(OWNER).role(GroupRole.ADMIN).build());
    group.addMember(GroupMember.builder().userId(MEMBER).role(GroupRole.MEMBER).build());
    group = groupRepository.save(group);
  }

  @AfterEach
  void tearDown() {
    groupRepository.deleteById(group.getId());
    replicatedUserRepository.deleteById(OWNER);
  }

  // --- Joining ---

  @Test
  void aSignedOutVisitorSeesOnlyTheGroupsNameAndWhoInvitedThem() throws Exception {
    String token = createInvite(OWNER);

    mockMvc
        .perform(get("/invites/" + token))
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json(
                    """
                    {"groupName": "Flat 12", "invitedBy": "Maya Lindqvist", "joinedGroupId": null}
                    """,
                    true));
  }

  @Test
  void oneLinkLetsSeveralPeopleInAsRegularMembers() throws Exception {
    String token = createInvite(OWNER);
    perform(get("/groups/" + group.getId()), VISITOR).andExpect(status().isForbidden());

    accept(token, VISITOR)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Flat 12"));
    accept(token, OTHER_VISITOR).andExpect(status().isOk());

    assertThat(roleOf(VISITOR)).isEqualTo(GroupRole.MEMBER);
    assertThat(roleOf(OTHER_VISITOR)).isEqualTo(GroupRole.MEMBER);
    perform(get("/groups/" + group.getId()), VISITOR).andExpect(status().isOk());
  }

  @Test
  void joiningNeedsAnAccount() throws Exception {
    String token = createInvite(OWNER);

    mockMvc.perform(post("/invites/" + token + "/accept")).andExpect(status().isUnauthorized());

    assertThat(groupMemberRepository.findByGroupId(group.getId())).hasSize(2);
  }

  @Test
  void aMemberIsSentToTheGroupUnchangedEvenByADeadLink() throws Exception {
    String token = createInvite(MEMBER);
    preview(token, OWNER)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.joinedGroupId").value(group.getId()));

    expireAllInvites();

    preview(token, OWNER)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.joinedGroupId").value(group.getId()));
    accept(token, OWNER).andExpect(status().isOk());
    assertThat(roleOf(OWNER)).isEqualTo(GroupRole.ADMIN);
    assertThat(groupMemberRepository.findByGroupId(group.getId())).hasSize(2);
  }

  @Test
  void joiningTwiceAtTheSameMomentAddsThePersonOnce() throws Exception {
    String token = createInvite(OWNER);
    int clicks = 4;
    CyclicBarrier together = new CyclicBarrier(clicks);
    Callable<Integer> click =
        () -> {
          together.await();
          return accept(token, VISITOR).andReturn().getResponse().getStatus();
        };

    ExecutorService browser = Executors.newFixedThreadPool(clicks);
    try {
      for (Future<Integer> answer : browser.invokeAll(List.of(click, click, click, click))) {
        assertThat(answer.get()).isEqualTo(200);
      }
    } finally {
      browser.shutdownNow();
    }

    assertThat(groupMemberRepository.findByGroupId(group.getId())).hasSize(3);
  }

  // --- When a link stops working ---

  @Test
  void anUnknownLinkIsNotFound() throws Exception {
    mockMvc.perform(get("/invites/no-such-link")).andExpect(status().isNotFound());
    accept("no-such-link", VISITOR).andExpect(status().isNotFound());
  }

  @Test
  void anExpiredLinkLetsNobodyIn() throws Exception {
    String token = createInvite(OWNER);

    expireAllInvites();

    assertDead(token);
  }

  @Test
  void turningLinksOffStopsEveryLinkOfTheGroupAtOnce() throws Exception {
    String fromOwner = createInvite(OWNER);
    String fromMember = createInvite(MEMBER);

    perform(delete(invitesUrl()), OWNER).andExpect(status().isNoContent());

    assertDead(fromOwner);
    assertDead(fromMember);
    accept(createInvite(OWNER), VISITOR).andExpect(status().isOk());
  }

  @Test
  void aLinkDiesWithItsCreatorsRightToAddMembers() throws Exception {
    String fromOwner = createInvite(OWNER);
    String fromMember = createInvite(MEMBER);

    allowMembersToManageMembers(false);

    assertDead(fromMember);
    preview(fromOwner, VISITOR).andExpect(status().isOk());
  }

  @Test
  void aLinkDiesWhenItsCreatorLeaves() throws Exception {
    String fromOwner = createInvite(OWNER);
    String fromMember = createInvite(MEMBER);

    removeMember(MEMBER, MEMBER);

    assertDead(fromMember);
    preview(fromOwner, VISITOR).andExpect(status().isOk());
  }

  @Test
  void aDeletedGroupsLinkIsDead() throws Exception {
    String token = createInvite(OWNER);

    perform(delete("/groups/" + group.getId()), OWNER).andExpect(status().isNoContent());

    assertDead(token);
    accept(token, MEMBER).andExpect(status().isGone());
    preview(token, MEMBER).andExpect(status().isGone());
    perform(post(invitesUrl()), OWNER).andExpect(status().isNotFound());
    perform(get(invitesUrl()), OWNER).andExpect(status().isNotFound());
    perform(delete(invitesUrl()), OWNER).andExpect(status().isNotFound());
  }

  @Test
  void someoneRemovedByAnAdminCannotComeBackThroughTheLink() throws Exception {
    String token = createInvite(OWNER);
    accept(token, VISITOR).andExpect(status().isOk());

    removeMember(VISITOR, OWNER);

    accept(token, VISITOR).andExpect(status().isGone());
    assertThat(groupMemberRepository.existsByGroupIdAndUserId(group.getId(), VISITOR)).isFalse();
  }

  @Test
  void someoneWhoLeftByThemselvesCanComeBackThroughTheLink() throws Exception {
    String token = createInvite(OWNER);
    accept(token, VISITOR).andExpect(status().isOk());

    removeMember(VISITOR, VISITOR);

    accept(token, VISITOR).andExpect(status().isOk());
  }

  // --- When the group changes hands ---

  @Test
  void handingTheGroupOverKeepsTheFormerOwnersLinkWhileTheyMayAddMembers() throws Exception {
    String token = createInvite(OWNER);

    transferOwnership(MEMBER, OWNER);
    allowMembersToManageMembers(false);

    // The former owner stays an admin, so the link goes on working and either of them can stop it.
    accept(token, VISITOR).andExpect(status().isOk());
    perform(post(invitesUrl()), OWNER).andExpect(status().isCreated());
    perform(post(invitesUrl()), MEMBER).andExpect(status().isCreated());

    // Once the new owner demotes them, their link goes with their right to add members.
    demote(OWNER, MEMBER);
    accept(token, OTHER_VISITOR).andExpect(status().isGone());
    perform(post(invitesUrl()), OWNER).andExpect(status().isForbidden());
  }

  @Test
  void aFormerOwnersLinkDiesWhenTheyLeave() throws Exception {
    String token = createInvite(OWNER);

    transferOwnership(MEMBER, OWNER);
    removeMember(OWNER, OWNER);

    assertDead(token);
  }

  @Test
  void someoneRemovedCannotComeBackThroughAnyEarlierLinkTheirOwnIncluded() throws Exception {
    String own = createInvite(MEMBER);
    String fromOwner = createInvite(OWNER);

    removeMember(MEMBER, OWNER);

    accept(own, MEMBER).andExpect(status().isGone());
    accept(fromOwner, MEMBER).andExpect(status().isGone());
    assertDead(fromOwner);
  }

  @Test
  void aLinkWorksAgainOnceItsCreatorIsBack() throws Exception {
    String fromMember = createInvite(MEMBER);
    String fromOwner = createInvite(OWNER);
    removeMember(MEMBER, MEMBER);
    assertDead(fromMember);

    accept(fromOwner, MEMBER).andExpect(status().isOk());

    accept(fromMember, VISITOR).andExpect(status().isOk());
  }

  // --- When two people act at the same moment ---

  @Test
  void nobodyJoinsAGroupThatIsBeingDeleted() throws Exception {
    String token = createInvite(OWNER);

    int joined = overlapping().statusOfSecond(as(OWNER, deleteGroup()), as(VISITOR, join(token)));

    assertThat(joined).isEqualTo(410);
    assertNotAMember(VISITOR);
  }

  @Test
  void deletingAGroupWaitsForSomeoneWhoIsJoining() throws Exception {
    String token = createInvite(OWNER);

    int deleted = overlapping().statusOfSecond(as(VISITOR, join(token)), as(OWNER, deleteGroup()));

    assertThat(deleted).isEqualTo(204);
    perform(get("/groups/" + group.getId()), VISITOR).andExpect(status().is4xxClientError());
  }

  @Test
  void nobodyJoinsThroughALinkThatIsBeingTurnedOff() throws Exception {
    String token = createInvite(OWNER);

    int joined =
        overlapping().statusOfSecond(as(OWNER, delete(invitesUrl())), as(VISITOR, join(token)));

    assertThat(joined).isEqualTo(410);
    assertNotAMember(VISITOR);
  }

  @Test
  void turningLinksOffWaitsForSomeoneWhoIsJoining() throws Exception {
    String token = createInvite(OWNER);

    int turnedOff =
        overlapping().statusOfSecond(as(VISITOR, join(token)), as(OWNER, delete(invitesUrl())));

    assertThat(turnedOff).isEqualTo(204);
    assertThat(roleOf(VISITOR)).isEqualTo(GroupRole.MEMBER);
    accept(token, OTHER_VISITOR).andExpect(status().isGone());
  }

  @Test
  void someoneCannotRejoinWhileTheyAreBeingRemoved() throws Exception {
    String token = createInvite(OWNER);

    int rejoined =
        overlapping()
            .statusOfSecond(
                as(OWNER, delete("/groups/" + group.getId() + "/members/" + MEMBER)),
                as(MEMBER, join(token)));

    assertThat(rejoined).isEqualTo(410);
    assertNotAMember(MEMBER);
  }

  @Test
  void aGroupThatIsBeingDeletedGetsNoNewLink() throws Exception {
    int created =
        overlapping().statusOfSecond(as(OWNER, deleteGroup()), as(OWNER, post(invitesUrl())));

    assertThat(created).isEqualTo(404);
    assertThat(inviteRepository.findAll())
        .extracting(GroupInvite::getGroupId)
        .doesNotContain(group.getId());
  }

  // --- Who may handle links ---

  @Test
  void whoeverMayAddMembersMayHandleLinks() throws Exception {
    perform(post(invitesUrl()), MEMBER).andExpect(status().isCreated());
    perform(get(invitesUrl()), MEMBER).andExpect(status().isOk());

    allowMembersToManageMembers(false);

    perform(post(invitesUrl()), MEMBER).andExpect(status().isForbidden());
    perform(get(invitesUrl()), MEMBER).andExpect(status().isForbidden());
    perform(delete(invitesUrl()), MEMBER).andExpect(status().isForbidden());
    perform(post(invitesUrl()), OWNER).andExpect(status().isCreated());
  }

  @Test
  void outsidersMayNotHandleLinks() throws Exception {
    String token = createInvite(OWNER);

    perform(post(invitesUrl()), VISITOR).andExpect(status().isForbidden());
    perform(get(invitesUrl()), VISITOR).andExpect(status().isForbidden());
    perform(delete(invitesUrl()), VISITOR).andExpect(status().isForbidden());
    mockMvc.perform(get(invitesUrl())).andExpect(status().isUnauthorized());

    preview(token, VISITOR).andExpect(status().isOk());
  }

  @Test
  void aPlatformAdminOutsideTheGroupCanTurnLinksOffButNotInvite() throws Exception {
    String token = createInvite(OWNER);
    String admin =
        "Bearer "
            + jwtUtil.generateToken(
                String.valueOf(PLATFORM_ADMIN), PLATFORM_ADMIN, List.of("ROLE_ADMIN"));

    mockMvc
        .perform(post(invitesUrl()).header(HttpHeaders.AUTHORIZATION, admin))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(delete(invitesUrl()).header(HttpHeaders.AUTHORIZATION, admin))
        .andExpect(status().isNoContent());

    assertDead(token);
  }

  @Test
  void theListShowsLiveLinksWithoutTheirTokens() throws Exception {
    createInvite(OWNER);
    expireAllInvites();
    String token = createInvite(MEMBER);

    String list =
        perform(get(invitesUrl()), OWNER)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].createdBy").value(MEMBER))
            .andExpect(jsonPath("$[0].expiresAt").isNotEmpty())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(list).doesNotContain(token);
    assertThat(inviteRepository.findAll())
        .extracting(GroupInvite::getTokenHash)
        .doesNotContain(token);
  }

  // --- Helpers ---

  private String invitesUrl() {
    return "/groups/" + group.getId() + "/invites";
  }

  private String createInvite(long userId) throws Exception {
    String created =
        perform(post(invitesUrl()), userId)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.read(created, "$.token");
  }

  private ResultActions preview(String token, long userId) throws Exception {
    return perform(get("/invites/" + token), userId);
  }

  private ResultActions accept(String token, long userId) throws Exception {
    return perform(post("/invites/" + token + "/accept"), userId);
  }

  private ResultActions perform(MockHttpServletRequestBuilder request, long userId)
      throws Exception {
    return mockMvc.perform(as(userId, request));
  }

  private MockHttpServletRequestBuilder as(long userId, MockHttpServletRequestBuilder request) {
    String token = jwtUtil.generateToken(String.valueOf(userId), userId, List.of("ROLE_USER"));
    return request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
  }

  private MockHttpServletRequestBuilder join(String token) {
    return post("/invites/" + token + "/accept");
  }

  private MockHttpServletRequestBuilder deleteGroup() {
    return delete("/groups/" + group.getId());
  }

  private OverlappingRequests overlapping() {
    return new OverlappingRequests(mockMvc, transactionManager);
  }

  private void assertNotAMember(long userId) {
    assertThat(groupMemberRepository.existsByGroupIdAndUserId(group.getId(), userId)).isFalse();
  }

  private void transferOwnership(long newOwner, long actorId) throws Exception {
    perform(
            put("/groups/" + group.getId() + "/owner")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":" + newOwner + "}"),
            actorId)
        .andExpect(status().isOk());
  }

  private void demote(long userId, long actorId) throws Exception {
    perform(
            put("/groups/" + group.getId() + "/members/" + userId + "/role")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"MEMBER\"}"),
            actorId)
        .andExpect(status().isOk());
  }

  /** Gone for a signed-out visitor and for a signed-in one, and joining adds nobody. */
  private void assertDead(String token) throws Exception {
    mockMvc.perform(get("/invites/" + token)).andExpect(status().isGone());
    preview(token, VISITOR).andExpect(status().isGone());
    accept(token, VISITOR)
        .andExpect(status().isGone())
        .andExpect(jsonPath("$.detail").value("This invite link has expired or was turned off"));
    assertThat(groupMemberRepository.existsByGroupIdAndUserId(group.getId(), VISITOR)).isFalse();
  }

  private void removeMember(long userId, long actorId) throws Exception {
    perform(delete("/groups/" + group.getId() + "/members/" + userId), actorId)
        .andExpect(status().isNoContent());
  }

  private void allowMembersToManageMembers(boolean allowed) {
    Group current = groupRepository.findById(group.getId()).orElseThrow();
    current.setAllowMembersToManageMembers(allowed);
    groupRepository.save(current);
  }

  private void expireAllInvites() {
    List<GroupInvite> invites = inviteRepository.findAll();
    invites.forEach(invite -> invite.setExpiresAt(Instant.now().minusSeconds(1)));
    inviteRepository.saveAll(invites);
  }

  private GroupRole roleOf(long userId) {
    return groupMemberRepository
        .findByGroupIdAndUserId(group.getId(), userId)
        .orElseThrow()
        .getRole();
  }
}
