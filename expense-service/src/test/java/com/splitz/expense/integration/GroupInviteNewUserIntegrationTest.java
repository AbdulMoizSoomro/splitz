package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.jayway.jsonpath.JsonPath;
import com.splitz.expense.client.RestClientUserClient;
import com.splitz.expense.dto.UserResponse;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.ReplicatedUser;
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
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Joining by link right after registering, when this service has no copy of the user yet and has to
 * ask user-service. Only that remote call is replaced here.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GroupInviteNewUserIntegrationTest {

  private static final long OWNER = 9_300_001L;
  private static final long NEWCOMER = 9_300_002L;

  @Autowired private MockMvc mockMvc;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private ReplicatedUserRepository replicatedUserRepository;

  @MockBean private RestClientUserClient userService;

  private final ExecutorService others = Executors.newCachedThreadPool();
  private Group group;
  private String token;

  @BeforeEach
  void setUp() throws Exception {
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
    group = groupRepository.save(group);
    token =
        JsonPath.read(
            send(OWNER, post("/groups/" + group.getId() + "/invites")).getContentAsString(),
            "$.token");
  }

  @AfterEach
  void tearDown() {
    others.shutdownNow();
    groupRepository.deleteById(group.getId());
    replicatedUserRepository.deleteById(OWNER);
    if (replicatedUserRepository.existsById(NEWCOMER)) {
      replicatedUserRepository.deleteById(NEWCOMER);
    }
  }

  @Test
  void theGroupIsNotLockedWhileUserServiceIsAsked() throws Exception {
    // Renaming the group needs the same lock as every change to its money.
    Callable<Boolean> groupIsFree =
        () -> {
          Future<Integer> rename =
              others.submit(
                  () ->
                      send(
                              OWNER,
                              put("/groups/" + group.getId())
                                  .contentType(MediaType.APPLICATION_JSON)
                                  .content("{\"name\":\"Renamed\"}"))
                          .getStatus());
          return rename.get(5, TimeUnit.SECONDS) == 200;
        };
    when(userService.getUserById(NEWCOMER))
        .thenAnswer(call -> groupIsFree.call() ? Optional.of(newcomer()) : Optional.empty());
    when(userService.existsById(NEWCOMER)).thenAnswer(call -> groupIsFree.call());

    assertThat(join(NEWCOMER)).isEqualTo(200);

    assertThat(isMember(NEWCOMER)).isTrue();
    verify(userService, times(1)).getUserById(NEWCOMER);
    verify(userService, never()).existsById(anyLong());
  }

  @Test
  void clickingTwiceRightAfterRegisteringStillWorks() throws Exception {
    int clicks = 4;
    CyclicBarrier together = new CyclicBarrier(clicks);
    when(userService.getUserById(NEWCOMER))
        .thenAnswer(
            call -> {
              // All of them find no local copy, and so all of them try to save one.
              together.await(10, TimeUnit.SECONDS);
              return Optional.of(newcomer());
            });
    Callable<Integer> click = () -> join(NEWCOMER);

    for (Future<Integer> answer : others.invokeAll(List.of(click, click, click, click))) {
      assertThat(answer.get()).isEqualTo(200);
    }

    assertThat(groupMemberRepository.findByGroupId(group.getId())).hasSize(2);
  }

  @Test
  void someoneUserServiceDoesNotKnowCannotJoin() throws Exception {
    when(userService.getUserById(NEWCOMER)).thenReturn(Optional.empty());

    assertThat(join(NEWCOMER)).isEqualTo(404);

    assertThat(isMember(NEWCOMER)).isFalse();
  }

  @Test
  void aMemberIsLetThroughWithoutAskingUserService() throws Exception {
    replicatedUserRepository.deleteById(OWNER);

    assertThat(join(OWNER)).isEqualTo(200);

    verifyNoInteractions(userService);
    replicatedUserRepository.save(
        ReplicatedUser.builder().userId(OWNER).username("maya").updatedAt(Instant.now()).build());
  }

  private int join(long userId) throws Exception {
    return send(userId, post("/invites/" + token + "/accept")).getStatus();
  }

  private MockHttpServletResponse send(long userId, MockHttpServletRequestBuilder request)
      throws Exception {
    String jwt = jwtUtil.generateToken(String.valueOf(userId), userId, List.of("ROLE_USER"));
    return mockMvc
        .perform(request.header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt))
        .andReturn()
        .getResponse();
  }

  private boolean isMember(long userId) {
    return groupMemberRepository.existsByGroupIdAndUserId(group.getId(), userId);
  }

  private static UserResponse newcomer() {
    UserResponse user = new UserResponse();
    user.setId(NEWCOMER);
    user.setUsername("ben");
    user.setFirstName("Ben");
    user.setLastName("Okafor");
    user.setEmail("ben@example.com");
    return user;
  }
}
