package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.ReplicatedUser;
import com.splitz.expense.repository.GroupInviteRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.ReplicatedUserRepository;
import com.splitz.security.JwtUtil;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * A user-service that accepts connections but never answers must not hang a request, be taken for
 * "no such user", or leave half of a change behind.
 */
@SpringBootTest(properties = "services.user-service.read-timeout=300ms")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class UserServiceTimeoutIntegrationTest {

  private static final long OWNER = 9_300_001L;
  private static final long KNOWN = 9_300_002L;
  private static final long UNKNOWN = 9_300_003L;

  /** The operating system completes the connection; nothing ever reads the request or replies. */
  private static ServerSocket silentServer;

  @Autowired private MockMvc mockMvc;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private GroupInviteRepository inviteRepository;
  @Autowired private ReplicatedUserRepository replicatedUserRepository;

  private Group group;

  @DynamicPropertySource
  static void pointAtSilentServer(DynamicPropertyRegistry registry) throws IOException {
    silentServer = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
    registry.add(
        "services.user-service.url", () -> "http://127.0.0.1:" + silentServer.getLocalPort());
  }

  @AfterAll
  static void closeSilentServer() throws IOException {
    silentServer.close();
  }

  /** Only the owner and one other person have a local copy, so only they need no lookup. */
  @BeforeEach
  void setUp() {
    replicatedUserRepository.save(localCopy(OWNER));
    replicatedUserRepository.save(localCopy(KNOWN));
    group = Group.builder().name("Flat 12").createdBy(OWNER).active(true).build();
    group.addMember(GroupMember.builder().userId(OWNER).role(GroupRole.ADMIN).build());
    group = groupRepository.save(group);
  }

  @AfterEach
  void tearDown() {
    groupRepository.deleteById(group.getId());
    replicatedUserRepository.deleteAllById(
        List.of(OWNER, KNOWN).stream().filter(replicatedUserRepository::existsById).toList());
  }

  @Test
  void listingPeopleToAdd() {
    assertUnavailable(OWNER, get(groupUrl() + "/potential-members"));
  }

  @Test
  void creatingAnInviteSavesNone() {
    replicatedUserRepository.deleteById(OWNER);
    long before = inviteRepository.count();

    assertUnavailable(OWNER, post(groupUrl() + "/invites"));

    assertThat(inviteRepository.count()).isEqualTo(before);
  }

  @Test
  void acceptingAnInviteDoesNotJoinAndTheLinkStillWorksAfterwards() throws Exception {
    String invite =
        mockMvc
            .perform(as(OWNER, post(groupUrl() + "/invites")))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String link = "/invites/" + JsonPath.read(invite, "$.token");

    assertUnavailable(UNKNOWN, post(link + "/accept"));

    assertOnlyTheOwnerIsInTheGroup();
    mockMvc.perform(as(UNKNOWN, get(link))).andExpect(status().isOk());
    mockMvc.perform(as(KNOWN, post(link + "/accept"))).andExpect(status().isOk());
  }

  @Test
  void addingAMemberAddsNobody() {
    assertUnavailable(
        OWNER, json(post(groupUrl() + "/members"), "{\"userId\": %d}".formatted(UNKNOWN)));

    assertOnlyTheOwnerIsInTheGroup();
  }

  @Test
  void addingSeveralMembersDoesNotKeepTheOnesAlreadyChecked() {
    assertUnavailable(
        OWNER,
        json(
            post(groupUrl() + "/members/bulk"),
            "{\"userIds\": [%d, %d]}".formatted(KNOWN, UNKNOWN)));

    assertOnlyTheOwnerIsInTheGroup();
  }

  @Test
  void creatingAGroupWithMembersLeavesNoGroupBehind() {
    long before = groupRepository.count();

    assertUnavailable(
        OWNER,
        json(
            post("/groups"),
            "{\"name\": \"Trip\", \"memberUserIds\": [%d, %d]}".formatted(KNOWN, UNKNOWN)));

    assertThat(groupRepository.count()).isEqualTo(before);
  }

  private void assertUnavailable(long userId, MockHttpServletRequestBuilder request) {
    assertTimeoutPreemptively(
        Duration.ofSeconds(10),
        () ->
            mockMvc
                .perform(as(userId, request))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.title").value("User Service Unavailable"))
                .andExpect(content().string(not(containsString("127.0.0.1")))));
  }

  private void assertOnlyTheOwnerIsInTheGroup() {
    assertThat(groupMemberRepository.findByGroupId(group.getId()))
        .extracting(GroupMember::getUserId)
        .containsExactly(OWNER);
  }

  private MockHttpServletRequestBuilder as(long userId, MockHttpServletRequestBuilder request) {
    String token = jwtUtil.generateToken(String.valueOf(userId), userId, List.of("ROLE_USER"));
    return request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
  }

  private static MockHttpServletRequestBuilder json(
      MockHttpServletRequestBuilder request, String body) {
    return request.contentType(MediaType.APPLICATION_JSON).content(body);
  }

  private String groupUrl() {
    return "/groups/" + group.getId();
  }

  private static ReplicatedUser localCopy(long userId) {
    return ReplicatedUser.builder()
        .userId(userId)
        .username("user" + userId)
        .updatedAt(Instant.now())
        .build();
  }
}
