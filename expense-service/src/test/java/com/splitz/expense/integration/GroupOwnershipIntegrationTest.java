package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.TransferOwnershipRequest;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.service.MembershipService;
import com.splitz.security.JwtUtil;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Handing a group to another member, and the Ownership Invariant that has to survive it. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GroupOwnershipIntegrationTest {

  private static final long OWNER = 100L;
  private static final long SUCCESSOR = 200L;
  private static final long ADMIN = 300L;
  private static final long OUTSIDER = 900L;

  @Autowired private MockMvc mockMvc;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private MembershipService membershipService;
  @Autowired private PlatformTransactionManager transactionManager;

  @MockBean private UserClient userClient;

  @BeforeEach
  @AfterEach
  void cleanUp() {
    groupMemberRepository.deleteAll();
    groupRepository.deleteAll();
  }

  @Test
  void aPlainMemberWhoIsHandedTheGroupCanRunIt() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.MEMBER);

    transfer(groupId, SUCCESSOR, OWNER)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.createdBy").value(SUCCESSOR))
        .andExpect(jsonPath("$.members[?(@.userId==200)].role").value("ADMIN"))
        .andExpect(jsonPath("$.members[?(@.userId==100)].role").value("ADMIN"));

    mockMvc
        .perform(as(SUCCESSOR, put("/groups/" + groupId), "{\"name\":\"Renamed\"}"))
        .andExpect(status().isOk());
    mockMvc
        .perform(demote(groupId, OWNER, SUCCESSOR))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.members[?(@.userId==100)].role").value("MEMBER"));
    mockMvc.perform(as(SUCCESSOR, delete("/groups/" + groupId))).andExpect(status().isNoContent());
  }

  @Test
  void anOwnerCanLeaveOnceTheyHaveHandedTheGroupOver() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.MEMBER);

    mockMvc.perform(leave(groupId, OWNER)).andExpect(status().isForbidden());

    transfer(groupId, SUCCESSOR, OWNER).andExpect(status().isOk());
    mockMvc.perform(leave(groupId, OWNER)).andExpect(status().isNoContent());

    assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, OWNER)).isFalse();
    assertOwnedBySuccessor(groupId);
  }

  @Test
  void theFormerOwnerHasNoSpecialPowersLeft() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.MEMBER);
    transfer(groupId, SUCCESSOR, OWNER).andExpect(status().isOk());

    transfer(groupId, OWNER, OWNER).andExpect(status().isForbidden());
    mockMvc.perform(demote(groupId, SUCCESSOR, OWNER)).andExpect(status().isForbidden());
    mockMvc
        .perform(as(OWNER, delete("/groups/" + groupId + "/members/" + SUCCESSOR)))
        .andExpect(status().isForbidden());

    assertOwnedBySuccessor(groupId);
  }

  @Test
  void onlyTheOwnerCanHandTheGroupOver() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.MEMBER);

    for (long actor : new long[] {ADMIN, SUCCESSOR, OUTSIDER}) {
      transfer(groupId, SUCCESSOR, actor)
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.detail").value("Only the group owner can transfer ownership"));
    }

    assertThat(ownerOf(groupId)).isEqualTo(OWNER);
  }

  @Test
  void theNewOwnerHasToBeAnotherCurrentMember() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.MEMBER);

    transfer(groupId, OUTSIDER, OWNER)
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.detail").value("Member not found in this group"));
    transfer(groupId, OWNER, OWNER)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.detail").value("This member already owns the group"));
    mockMvc
        .perform(as(OWNER, put("/groups/" + groupId + "/owner"), "{}"))
        .andExpect(status().isBadRequest());

    assertThat(ownerOf(groupId)).isEqualTo(OWNER);
  }

  @Test
  void aSuccessorCannotLeaveWhileTheGroupIsBeingHandedToThem() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.ADMIN);

    assertThat(statusWhenSentDuringTransfer(groupId, leave(groupId, SUCCESSOR))).isEqualTo(403);

    assertOwnedBySuccessor(groupId);
  }

  @Test
  void aSuccessorCannotBeDemotedWhileTheGroupIsBeingHandedToThem() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.ADMIN);

    assertThat(statusWhenSentDuringTransfer(groupId, demote(groupId, SUCCESSOR, OWNER)))
        .isEqualTo(403);

    assertOwnedBySuccessor(groupId);
  }

  @Test
  void renamingTheGroupDuringATransferDoesNotUndoIt() throws Exception {
    long groupId = groupWithSuccessorAs(GroupRole.ADMIN);

    int status =
        statusWhenSentDuringTransfer(
            groupId, as(OWNER, put("/groups/" + groupId), "{\"name\":\"Renamed\"}"));

    assertThat(status).isEqualTo(200);
    assertThat(groupRepository.findById(groupId).orElseThrow().getName()).isEqualTo("Renamed");
    assertOwnedBySuccessor(groupId);
  }

  /**
   * Sends the request while a transfer to the successor is done but not committed yet, then commits
   * it. The request has to wait, and be judged on who owns the group afterwards.
   */
  private int statusWhenSentDuringTransfer(long groupId, MockHttpServletRequestBuilder request)
      throws Exception {
    ExecutorService otherUser = Executors.newSingleThreadExecutor();
    try {
      Future<Integer> response =
          new TransactionTemplate(transactionManager)
              .execute(
                  transaction -> {
                    membershipService.transferOwnership(
                        groupId, new TransferOwnershipRequest(SUCCESSOR), OWNER);
                    groupRepository.flush();
                    Future<Integer> waiting =
                        otherUser.submit(
                            () -> mockMvc.perform(request).andReturn().getResponse().getStatus());
                    assertThatThrownBy(() -> waiting.get(500, TimeUnit.MILLISECONDS))
                        .isInstanceOf(TimeoutException.class);
                    return waiting;
                  });
      return response.get(10, TimeUnit.SECONDS);
    } finally {
      otherUser.shutdownNow();
    }
  }

  private void assertOwnedBySuccessor(long groupId) {
    assertThat(ownerOf(groupId)).isEqualTo(SUCCESSOR);
    assertThat(groupMemberRepository.findByGroupIdAndUserId(groupId, SUCCESSOR))
        .hasValueSatisfying(owner -> assertThat(owner.getRole()).isEqualTo(GroupRole.ADMIN));
  }

  private long ownerOf(long groupId) {
    return groupRepository.findById(groupId).orElseThrow().getCreatedBy();
  }

  private long groupWithSuccessorAs(GroupRole role) {
    Group group = Group.builder().name("Flat").createdBy(OWNER).active(true).build();
    group.addMember(GroupMember.builder().userId(OWNER).role(GroupRole.ADMIN).build());
    group.addMember(GroupMember.builder().userId(ADMIN).role(GroupRole.ADMIN).build());
    group.addMember(GroupMember.builder().userId(SUCCESSOR).role(role).build());
    return groupRepository.save(group).getId();
  }

  private ResultActions transfer(long groupId, long newOwner, long actor) throws Exception {
    return mockMvc.perform(
        as(actor, put("/groups/" + groupId + "/owner"), "{\"userId\":" + newOwner + "}"));
  }

  private MockHttpServletRequestBuilder demote(long groupId, long member, long actor) {
    return as(
        actor, put("/groups/" + groupId + "/members/" + member + "/role"), "{\"role\":\"MEMBER\"}");
  }

  private MockHttpServletRequestBuilder leave(long groupId, long member) {
    return as(member, delete("/groups/" + groupId + "/members/" + member));
  }

  private MockHttpServletRequestBuilder as(
      long userId, MockHttpServletRequestBuilder request, String body) {
    return as(userId, request).contentType(APPLICATION_JSON).content(body);
  }

  private MockHttpServletRequestBuilder as(long userId, MockHttpServletRequestBuilder request) {
    String token = jwtUtil.generateToken(String.valueOf(userId), userId, List.of("ROLE_USER"));
    return request.header("Authorization", "Bearer " + token);
  }
}
