package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.CreateExpenseRequest;
import com.splitz.expense.dto.CreateSettlementRequest;
import com.splitz.expense.dto.SplitRequest;
import com.splitz.expense.dto.UpdateSimplificationSettingsRequest;
import com.splitz.expense.dto.UserResponse;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.SimplificationScope;
import com.splitz.expense.model.SplitType;
import com.splitz.expense.repository.ExpenseRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.PaymentRepository;
import com.splitz.security.JwtUtil;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.security.core.userdetails.User;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public class BalanceIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private ExpenseRepository expenseRepository;
  @Autowired private PaymentRepository paymentRepository;

  @MockBean private UserClient userClient;

  private Group group;

  private String tokenFor(long userId) {
    var user =
        User.withUsername(String.valueOf(userId)).password("").authorities(List.of()).build();
    return "Bearer " + jwtUtil.generateToken(user);
  }

  private String adminTokenFor(long userId) {
    return "Bearer " + jwtUtil.generateToken(String.valueOf(userId), userId, List.of("ROLE_ADMIN"));
  }

  @BeforeEach
  void setUp() {
    cleanup();
    group = Group.builder().name("Test Group").createdBy(100L).active(true).build();
    group = groupRepository.save(group);

    groupMemberRepository.save(
        GroupMember.builder().group(group).userId(100L).role(GroupRole.ADMIN).build());
    groupMemberRepository.save(
        GroupMember.builder().group(group).userId(101L).role(GroupRole.MEMBER).build());
    groupMemberRepository.save(
        GroupMember.builder().group(group).userId(102L).role(GroupRole.MEMBER).build());

    when(userClient.existsById(anyLong())).thenReturn(true);
  }

  @AfterEach
  void tearDown() {
    cleanup();
  }

  private void cleanup() {
    paymentRepository.deleteAll();
    expenseRepository.deleteAll();
    groupMemberRepository.deleteAll();
    groupRepository.deleteAll();
  }

  @Test
  void getGroupBalances_ReturnsEnrichedData() throws Exception {
    // Create an expense
    CreateExpenseRequest expenseRequest =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("90.00"))
            .paidBy(100L)
            .splitType(SplitType.EQUAL)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).build(),
                    SplitRequest.builder().userId(101L).build(),
                    SplitRequest.builder().userId(102L).build()))
            .build();

    mockMvc
        .perform(
            post("/groups/" + group.getId() + "/expenses")
                .header("Authorization", tokenFor(100L))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(expenseRequest)))
        .andExpect(status().isCreated());

    // Mock UserClient responses
    UserResponse u100 =
        UserResponse.builder().id(100L).username("alice").email("alice@example.com").build();
    UserResponse u101 =
        UserResponse.builder().id(101L).username("bob").email("bob@example.com").build();
    UserResponse u102 =
        UserResponse.builder().id(102L).username("charlie").email("charlie@example.com").build();

    when(userClient.getUsersByIds(anyList())).thenReturn(Arrays.asList(u100, u101, u102));

    // Get balances
    mockMvc
        .perform(
            get("/groups/" + group.getId() + "/balances").header("Authorization", tokenFor(100L)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.balances[?(@.userId==100)].username").value("alice"))
        .andExpect(jsonPath("$.balances[?(@.userId==101)].username").value("bob"))
        .andExpect(jsonPath("$.balances[?(@.userId==102)].username").value("charlie"))
        .andExpect(jsonPath("$.simplifiedDebts[0].fromUsername").exists())
        .andExpect(jsonPath("$.simplifiedDebts[0].toUsername").exists());
  }

  @Test
  void getUserBalances_ReturnsEnrichedData() throws Exception {
    UserResponse u100 =
        UserResponse.builder().id(100L).username("alice").email("alice@example.com").build();
    when(userClient.getUserById(100L)).thenReturn(Optional.of(u100));
    when(userClient.getUsersByIds(anyList())).thenReturn(List.of(u100));

    mockMvc
        .perform(get("/users/100/balances").header("Authorization", tokenFor(100L)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.userId").value(100L))
        .andExpect(jsonPath("$.username").value("alice"))
        .andExpect(jsonPath("$.email").value("alice@example.com"));
  }

  @Test
  void deleteExpense_UpdatesBalances() throws Exception {
    // 1. Create an expense (Alice pays 90, shared with Bob and Charlie)
    CreateExpenseRequest expenseRequest =
        CreateExpenseRequest.builder()
            .description("Dinner")
            .amount(new BigDecimal("90.00"))
            .paidBy(100L)
            .splitType(SplitType.EQUAL)
            .splits(
                Arrays.asList(
                    SplitRequest.builder().userId(100L).build(),
                    SplitRequest.builder().userId(101L).build(),
                    SplitRequest.builder().userId(102L).build()))
            .build();

    String response =
        mockMvc
            .perform(
                post("/groups/" + group.getId() + "/expenses")
                    .header("Authorization", tokenFor(100L))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(expenseRequest)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    Long expenseId = objectMapper.readTree(response).get("id").asLong();

    // 2. Verify balances (Alice: +60, Bob: -30, Charlie: -30)
    mockMvc
        .perform(
            get("/groups/" + group.getId() + "/balances").header("Authorization", tokenFor(100L)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.balances[?(@.userId==100)].balance").value(60.0))
        .andExpect(jsonPath("$.balances[?(@.userId==101)].balance").value(-30.0));

    // 3. Delete expense
    mockMvc
        .perform(
            delete("/groups/" + group.getId() + "/expenses/" + expenseId)
                .header("Authorization", tokenFor(100L)))
        .andExpect(status().isNoContent());

    // 4. Verify balances are back to zero
    mockMvc
        .perform(
            get("/groups/" + group.getId() + "/balances").header("Authorization", tokenFor(100L)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.balances[?(@.userId==100)].balance").value(0.0))
        .andExpect(jsonPath("$.balances[?(@.userId==101)].balance").value(0.0));
  }

  @Test
  void nonMemberCannotViewGroupBalances() throws Exception {
    mockMvc
        .perform(
            get("/groups/" + group.getId() + "/balances").header("Authorization", tokenFor(999L)))
        .andExpect(status().isForbidden());
  }

  @Test
  void memberCannotViewAnotherUsersBalances() throws Exception {
    // User 101 is a group member, but is NOT user 100; /users/100/balances is self-or-admin only
    mockMvc
        .perform(get("/users/100/balances").header("Authorization", tokenFor(101L)))
        .andExpect(status().isForbidden());
  }

  @Test
  void globalAdminWhoIsNotMemberCanViewGroupBalances() throws Exception {
    when(userClient.getUsersByIds(anyList())).thenReturn(Collections.emptyList());

    // 999 is NOT a group member, but the @security.isGroupMember check lets a global admin through
    mockMvc
        .perform(
            get("/groups/" + group.getId() + "/balances")
                .header("Authorization", adminTokenFor(999L)))
        .andExpect(status().isOk());
  }

  /**
   * Alice pays 90 and Bob pays 60, both split three ways. Originally Bob owes Alice 10 and Charlie
   * owes Alice 30 and Bob 20; simplified, Charlie owes Alice 40 and Bob 10, and Alice and Bob are
   * even. The two views differ for every pair, so a screen reading the wrong one is caught.
   */
  @Test
  void friendsListAndFriendPageReportTheSameBalance() throws Exception {
    addEqualExpense(100L, "90.00");
    addEqualExpense(101L, "60.00");

    assertBalancesSeenBy(100L, "0.00", "40.00");

    setSimplificationEnabled(false);

    assertBalancesSeenBy(100L, "10.00", "30.00");
  }

  @Test
  void directPaymentCountsForPeopleWhoShareNoGroup() throws Exception {
    long outsider = 555L;
    CreateSettlementRequest payment =
        CreateSettlementRequest.builder()
            .payerId(100L)
            .payeeId(outsider)
            .amount(new BigDecimal("12.00"))
            .build();
    mockMvc
        .perform(
            post("/payments/direct")
                .header("Authorization", tokenFor(100L))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(payment)))
        .andExpect(status().isCreated());

    assertThat(balanceInFriendsList(outsider, 100L)).isEqualByComparingTo("-12.00");
    JsonNode friendPage = getJson("/users/" + outsider + "/balances/with/100", outsider);
    assertThat(friendPage.get("netBalance").decimalValue()).isEqualByComparingTo("-12.00");
    assertThat(friendPage.get("directBalance").decimalValue()).isEqualByComparingTo("-12.00");
  }

  /** Checks one user's view of Bob (101) and Charlie (102) on both screens. */
  private void assertBalancesSeenBy(long userId, String withBob, String withCharlie)
      throws Exception {
    for (var expected : List.of(List.of("101", withBob), List.of("102", withCharlie))) {
      long friendId = Long.parseLong(expected.get(0));
      assertThat(balanceInFriendsList(userId, friendId)).isEqualByComparingTo(expected.get(1));
      JsonNode friendPage = getJson("/users/" + userId + "/balances/with/" + friendId, userId);
      assertThat(friendPage.get("netBalance").decimalValue()).isEqualByComparingTo(expected.get(1));
      assertThat(friendPage.get("groupBalances").get(0).get("balance").decimalValue())
          .isEqualByComparingTo(expected.get(1));
    }
  }

  /** The friends list leaves settled people out, so a missing entry means zero. */
  private BigDecimal balanceInFriendsList(long userId, long friendId) throws Exception {
    for (JsonNode person : getJson("/users/" + userId + "/counterparties", userId)) {
      if (person.get("userId").asLong() == friendId) {
        return person.get("balance").decimalValue();
      }
    }
    return BigDecimal.ZERO;
  }

  private void addEqualExpense(long payerId, String amount) throws Exception {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Shared cost")
            .amount(new BigDecimal(amount))
            .paidBy(payerId)
            .splitType(SplitType.EQUAL)
            .splits(
                List.of(
                    SplitRequest.builder().userId(100L).build(),
                    SplitRequest.builder().userId(101L).build(),
                    SplitRequest.builder().userId(102L).build()))
            .build();
    mockMvc
        .perform(
            post("/groups/" + group.getId() + "/expenses")
                .header("Authorization", tokenFor(payerId))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated());
  }

  private void setSimplificationEnabled(boolean enabled) throws Exception {
    UpdateSimplificationSettingsRequest request =
        new UpdateSimplificationSettingsRequest(enabled, SimplificationScope.INTRA_GROUP.name());
    mockMvc
        .perform(
            put("/groups/" + group.getId() + "/simplification-settings")
                .header("Authorization", tokenFor(100L))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isOk());
  }

  private JsonNode getJson(String path, long userId) throws Exception {
    String body =
        mockMvc
            .perform(get(path).header("Authorization", tokenFor(userId)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return objectMapper.readTree(body);
  }
}
