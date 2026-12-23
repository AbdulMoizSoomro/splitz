package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.CreateExpenseRequest;
import com.splitz.expense.dto.CreateSettlementRequest;
import com.splitz.expense.dto.SplitRequest;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.SplitType;
import com.splitz.expense.repository.ActivityLogRepository;
import com.splitz.expense.repository.ExpenseRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.GroupSimplificationSettingsRepository;
import com.splitz.expense.repository.PaymentRepository;
import com.splitz.expense.service.UserSimplificationPreferenceService;
import com.splitz.security.JwtUtil;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Deleting a group must never take away the only place where a debt in it can be settled. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GroupDeletionIntegrationTest {

  private static final long OWNER = 100L;
  private static final long ANNA = 200L;
  private static final long BEN = 300L;

  @Autowired private MockMvc mockMvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private UserSimplificationPreferenceService preferenceService;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private ExpenseRepository expenseRepository;
  @Autowired private PaymentRepository paymentRepository;
  @Autowired private ActivityLogRepository activityLogRepository;
  @Autowired private GroupSimplificationSettingsRepository settingsRepository;

  @MockBean private UserClient userClient;

  private long groupId;

  @BeforeEach
  void setUp() {
    cleanUp();
    Group group = Group.builder().name("Flat").createdBy(OWNER).active(true).build();
    group.addMember(GroupMember.builder().userId(OWNER).role(GroupRole.ADMIN).build());
    group.addMember(GroupMember.builder().userId(ANNA).role(GroupRole.MEMBER).build());
    group.addMember(GroupMember.builder().userId(BEN).role(GroupRole.MEMBER).build());
    groupId = groupRepository.save(group).getId();
  }

  @AfterEach
  void cleanUp() {
    paymentRepository.deleteAll();
    expenseRepository.deleteAll();
    activityLogRepository.deleteAll();
    settingsRepository.deleteAll();
    groupMemberRepository.deleteAll();
    groupRepository.deleteAll();
  }

  @Test
  void anOpenBalanceBlocksDeletionUntilThePaymentIsConfirmed() throws Exception {
    addExpense(OWNER, "80.00", OWNER, ANNA);
    expectRefusal("Cannot delete a group with open balances");

    // Everyone's balance is zero from here on, but only Anna says that she paid.
    long paymentId = pay(ANNA, OWNER, "40.00");
    expectRefusal("Cannot delete a group with unconfirmed payments");

    mockMvc
        .perform(as(OWNER, put("/payments/" + paymentId + "/confirm")))
        .andExpect(status().isOk());
    deleteGroup().andExpect(status().isNoContent());
    mockMvc.perform(as(ANNA, get("/groups"))).andExpect(jsonPath("$.length()").value(0));
  }

  @Test
  void debtsThatCancelOutBlockDeletionOnlyWhileTheGroupKeepsThemApart() throws Exception {
    // Each of the three owes one person 10 and is owed 10 by the other, so every balance is zero.
    addExpense(OWNER, "10.00", ANNA);
    addExpense(ANNA, "10.00", BEN);
    addExpense(BEN, "10.00", OWNER);

    simplifyDebts(false);
    expectRefusal("Cannot delete a group with open balances");

    simplifyDebts(true);
    deleteGroup().andExpect(status().isNoContent());
  }

  @Test
  void optingOutOfSimplifiedDebtsBringsNothingBackFromADeletedGroup() throws Exception {
    addExpense(OWNER, "10.00", ANNA);
    addExpense(ANNA, "10.00", BEN);
    addExpense(BEN, "10.00", OWNER);
    simplifyDebts(true);
    deleteGroup().andExpect(status().isNoContent());

    try {
      preferenceService.setAccountOptOut(OWNER, true);
      mockMvc
          .perform(as(OWNER, get("/users/" + OWNER + "/counterparties")))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$").isEmpty());
    } finally {
      preferenceService.setAccountOptOut(OWNER, false);
    }
  }

  @Test
  void nothingCanBeRecordedInADeletedGroup() throws Exception {
    deleteGroup().andExpect(status().isNoContent());

    mockMvc.perform(as(OWNER, get("/groups/" + groupId))).andExpect(status().isNotFound());
    mockMvc.perform(expense(OWNER, "80.00", OWNER, ANNA)).andExpect(status().isNotFound());
    mockMvc.perform(payment(ANNA, OWNER, "40.00")).andExpect(status().isNotFound());
    mockMvc
        .perform(as(OWNER, post("/groups/" + groupId + "/members"), "{\"userId\":400}"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(as(OWNER, put("/groups/" + groupId + "/owner"), "{\"userId\":" + ANNA + "}"))
        .andExpect(status().isNotFound());
    deleteGroup().andExpect(status().isNotFound());

    assertThat(expenseRepository.countByGroupId(groupId)).isZero();
    assertThat(paymentRepository.countByGroupId(groupId)).isZero();
  }

  @Test
  void aRetriedPaymentIsReplayedAfterItsGroupWasHandedOverAndDeleted() throws Exception {
    addExpense(ANNA, "80.00", OWNER, ANNA);
    String key = UUID.randomUUID().toString();
    MockHttpServletRequestBuilder payment =
        payment(OWNER, ANNA, "40.00").header("Idempotency-Key", key);
    String saved = createdBody(payment);

    // The key belongs to the person who paid, so it survives losing the group and leaving it.
    long paymentId = objectMapper.readTree(saved).get("id").asLong();
    mockMvc
        .perform(as(ANNA, put("/payments/" + paymentId + "/confirm")))
        .andExpect(status().isOk());
    mockMvc
        .perform(as(OWNER, put("/groups/" + groupId + "/owner"), "{\"userId\":" + ANNA + "}"))
        .andExpect(status().isOk());
    mockMvc
        .perform(as(OWNER, delete("/groups/" + groupId + "/members/" + OWNER)))
        .andExpect(status().isNoContent());
    assertThat(createdBody(payment)).isEqualTo(saved);
    // This route is for current members only, whatever the key.
    MockHttpServletRequestBuilder groupRoute =
        as(OWNER, post("/groups/" + groupId + "/payments"), paymentBody(OWNER, ANNA, "40.00"))
            .header("Idempotency-Key", key);
    mockMvc.perform(groupRoute).andExpect(status().isForbidden());

    mockMvc.perform(as(ANNA, delete("/groups/" + groupId))).andExpect(status().isNoContent());
    assertThat(createdBody(payment)).isEqualTo(saved);
    mockMvc.perform(groupRoute).andExpect(status().isForbidden());
    assertThat(paymentRepository.countByGroupId(groupId)).isEqualTo(1);
  }

  @Test
  void aPaymentRefusedByADeletedGroupLeavesNoRecordOfItsKey() throws Exception {
    deleteGroup().andExpect(status().isNoContent());
    String key = UUID.randomUUID().toString();

    mockMvc
        .perform(payment(ANNA, OWNER, "40.00").header("Idempotency-Key", key))
        .andExpect(status().isNotFound());

    assertThat(paymentRepository.countByGroupId(groupId)).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM payment_recordings WHERE request_key = ?",
                Integer.class,
                key))
        .isZero();
  }

  @Test
  void deletingAGroupKeepsItsExpensesInPersonalHistory() throws Exception {
    addExpense(OWNER, "80.00", OWNER);
    deleteGroup().andExpect(status().isNoContent());

    mockMvc
        .perform(as(OWNER, get("/activity")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.expenses[0].description").value("Rent"));
  }

  @Test
  void aDeletedGroupIsNotOfferedForSettlingUpWithAFriend() throws Exception {
    String withAnna = "/users/" + OWNER + "/balances/with/" + ANNA;
    mockMvc
        .perform(as(OWNER, get(withAnna)))
        .andExpect(jsonPath("$.groupBalances[0].groupId").value(groupId));

    deleteGroup().andExpect(status().isNoContent());

    mockMvc.perform(as(OWNER, get(withAnna))).andExpect(jsonPath("$.groupBalances").isEmpty());
  }

  private void expectRefusal(String reason) throws Exception {
    deleteGroup().andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(reason));
    mockMvc.perform(as(ANNA, get("/groups"))).andExpect(jsonPath("$[0].id").value(groupId));
  }

  private ResultActions deleteGroup() throws Exception {
    return mockMvc.perform(as(OWNER, delete("/groups/" + groupId)));
  }

  private void simplifyDebts(boolean enabled) throws Exception {
    mockMvc
        .perform(
            as(
                OWNER,
                put("/groups/" + groupId + "/simplification-settings"),
                "{\"simplificationEnabled\":" + enabled + "}"))
        .andExpect(status().isOk());
  }

  private void addExpense(long paidBy, String amount, long... splitBetween) throws Exception {
    mockMvc.perform(expense(paidBy, amount, splitBetween)).andExpect(status().isCreated());
  }

  private MockHttpServletRequestBuilder expense(long paidBy, String amount, long... splitBetween)
      throws Exception {
    return as(
        paidBy,
        post("/groups/" + groupId + "/expenses"),
        objectMapper.writeValueAsString(
            CreateExpenseRequest.builder()
                .description("Rent")
                .amount(new BigDecimal(amount))
                .paidBy(paidBy)
                .splitType(SplitType.EQUAL)
                .splits(
                    LongStream.of(splitBetween)
                        .mapToObj(userId -> SplitRequest.builder().userId(userId).build())
                        .toList())
                .build()));
  }

  private long pay(long payer, long payee, String amount) throws Exception {
    return objectMapper.readTree(createdBody(payment(payer, payee, amount))).get("id").asLong();
  }

  private String createdBody(MockHttpServletRequestBuilder request) throws Exception {
    return mockMvc
        .perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private MockHttpServletRequestBuilder payment(long payer, long payee, String amount)
      throws Exception {
    return as(payer, post("/payments"), paymentBody(payer, payee, amount));
  }

  private String paymentBody(long payer, long payee, String amount) throws Exception {
    return objectMapper.writeValueAsString(
        CreateSettlementRequest.builder()
            .groupId(groupId)
            .payerId(payer)
            .payeeId(payee)
            .amount(new BigDecimal(amount))
            .build());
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
