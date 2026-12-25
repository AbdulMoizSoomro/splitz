package com.splitz.expense.integration;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.AccountDeletionCheckDTO;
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
import com.splitz.security.JwtUtil;
import java.math.BigDecimal;
import java.util.List;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** An account may go only once nobody owes it anything, it owes nobody, and it owns no group. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountDeletionCheckIntegrationTest {

  private static final long OWNER = 100L;
  private static final long ANNA = 200L;
  private static final long BEN = 300L;

  private static final String OPEN_BALANCES = "There are open balances to settle.";
  private static final String UNCONFIRMED = "There are payments waiting to be confirmed.";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private ExpenseRepository expenseRepository;
  @Autowired private PaymentRepository paymentRepository;
  @Autowired private ActivityLogRepository activityLogRepository;
  @Autowired private GroupSimplificationSettingsRepository settingsRepository;

  @MockBean private UserClient userClient;

  private long flat;

  @BeforeEach
  void setUp() {
    cleanUp();
    flat = createGroup("Flat");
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
  void aSettledMemberMayGo() throws Exception {
    expectReasons(ANNA);
    // user-service is waiting for this answer, so the check must not call it back.
    verifyNoInteractions(userClient);
  }

  @Test
  void aDebtBlocksBothSidesUntilThePaymentIsConfirmed() throws Exception {
    addExpense(flat, ANNA, "80.00", ANNA, BEN);
    expectReasons(ANNA, OPEN_BALANCES);
    expectReasons(BEN, OPEN_BALANCES);

    long paymentId = pay(flat, BEN, ANNA, "40.00");
    expectReasons(ANNA, UNCONFIRMED);
    expectReasons(BEN, UNCONFIRMED);

    confirm(paymentId, ANNA);
    expectReasons(ANNA);
    expectReasons(BEN);
  }

  @Test
  void debtsThatCancelOutBlockOnlyWhileTheGroupKeepsThemApart() throws Exception {
    addExpense(flat, OWNER, "10.00", ANNA);
    addExpense(flat, ANNA, "10.00", BEN);
    addExpense(flat, BEN, "10.00", OWNER);

    simplifyDebts(false);
    expectReasons(ANNA, OPEN_BALANCES);

    simplifyDebts(true);
    expectReasons(ANNA);
  }

  @Test
  void oppositeDebtsInTwoGroupsDoNotCancelOut() throws Exception {
    long trip = createGroup("Trip");
    addExpense(flat, ANNA, "10.00", BEN);
    addExpense(trip, BEN, "10.00", ANNA);

    expectReasons(ANNA, OPEN_BALANCES);
  }

  @Test
  void aDirectBalanceBlocksUntilItIsPaidBack() throws Exception {
    confirm(pay(null, ANNA, BEN, "15.00"), BEN);
    expectReasons(ANNA, OPEN_BALANCES);
    expectReasons(BEN, OPEN_BALANCES);

    confirm(pay(null, BEN, ANNA, "15.00"), ANNA);
    expectReasons(ANNA);
    expectReasons(BEN);
  }

  @Test
  void ownedGroupsAreNamedUntilTheyAreHandedOverOrDeleted() throws Exception {
    long trip = createGroup("Trip");
    expectReasons(OWNER, "Owned groups must be handed over or deleted: Flat, Trip.");

    mockMvc
        .perform(as(OWNER, put("/groups/" + flat + "/owner"), "{\"userId\":" + ANNA + "}"))
        .andExpect(status().isOk());
    expectReasons(OWNER, "Owned groups must be handed over or deleted: Trip.");
    expectReasons(ANNA, "Owned groups must be handed over or deleted: Flat.");

    mockMvc.perform(as(OWNER, delete("/groups/" + trip))).andExpect(status().isNoContent());
    expectReasons(OWNER);
  }

  @Test
  void everythingInTheWayIsReportedAtOnce() throws Exception {
    addExpense(flat, OWNER, "80.00", OWNER, ANNA);
    pay(flat, ANNA, OWNER, "10.00");

    expectReasons(
        OWNER, OPEN_BALANCES, UNCONFIRMED, "Owned groups must be handed over or deleted: Flat.");
  }

  @Test
  void onlyThePersonAndAnAdminMayAsk() throws Exception {
    mockMvc.perform(as(BEN, check(ANNA))).andExpect(status().isForbidden());
    mockMvc.perform(check(ANNA)).andExpect(status().isUnauthorized());
    mockMvc
        .perform(check(ANNA).header("Authorization", bearer(BEN, "ROLE_ADMIN")))
        .andExpect(status().isOk());
  }

  /** Compares the whole body, because user-service reads exactly these fields. */
  private void expectReasons(long userId, String... reasons) throws Exception {
    mockMvc
        .perform(as(userId, check(userId)))
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json(
                    objectMapper.writeValueAsString(
                        new AccountDeletionCheckDTO(reasons.length == 0, List.of(reasons))),
                    true));
  }

  private static MockHttpServletRequestBuilder check(long userId) {
    return get("/users/" + userId + "/deletion-check");
  }

  private long createGroup(String name) {
    Group group = Group.builder().name(name).createdBy(OWNER).active(true).build();
    group.addMember(GroupMember.builder().userId(OWNER).role(GroupRole.ADMIN).build());
    group.addMember(GroupMember.builder().userId(ANNA).role(GroupRole.MEMBER).build());
    group.addMember(GroupMember.builder().userId(BEN).role(GroupRole.MEMBER).build());
    return groupRepository.save(group).getId();
  }

  private void simplifyDebts(boolean enabled) throws Exception {
    mockMvc
        .perform(
            as(
                OWNER,
                put("/groups/" + flat + "/simplification-settings"),
                "{\"simplificationEnabled\":" + enabled + "}"))
        .andExpect(status().isOk());
  }

  private void addExpense(long groupId, long paidBy, String amount, long... splitBetween)
      throws Exception {
    CreateExpenseRequest request =
        CreateExpenseRequest.builder()
            .description("Rent")
            .amount(new BigDecimal(amount))
            .paidBy(paidBy)
            .splitType(SplitType.EQUAL)
            .splits(
                LongStream.of(splitBetween)
                    .mapToObj(userId -> SplitRequest.builder().userId(userId).build())
                    .toList())
            .build();
    mockMvc
        .perform(
            as(
                paidBy,
                post("/groups/" + groupId + "/expenses"),
                objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated());
  }

  private long pay(Long groupId, long payer, long payee, String amount) throws Exception {
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .groupId(groupId)
            .payerId(payer)
            .payeeId(payee)
            .amount(new BigDecimal(amount))
            .build();
    String saved =
        mockMvc
            .perform(as(payer, post("/payments"), objectMapper.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return objectMapper.readTree(saved).get("id").asLong();
  }

  private void confirm(long paymentId, long payee) throws Exception {
    mockMvc
        .perform(as(payee, put("/payments/" + paymentId + "/confirm")))
        .andExpect(status().isOk());
  }

  private MockHttpServletRequestBuilder as(
      long userId, MockHttpServletRequestBuilder request, String body) {
    return as(userId, request).contentType(APPLICATION_JSON).content(body);
  }

  private MockHttpServletRequestBuilder as(long userId, MockHttpServletRequestBuilder request) {
    return request.header("Authorization", bearer(userId, "ROLE_USER"));
  }

  private String bearer(long userId, String role) {
    return "Bearer " + jwtUtil.generateToken(String.valueOf(userId), userId, List.of(role));
  }
}
