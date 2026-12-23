package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.client.UserClient;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.repository.ActivityLogRepository;
import com.splitz.expense.repository.ExpenseRepository;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.GroupSimplificationSettingsRepository;
import com.splitz.expense.repository.PaymentRepository;
import com.splitz.security.JwtUtil;
import java.math.BigDecimal;
import java.util.List;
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
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Deleting a group and removing a member are decided on the money in the group, so they must not
 * overlap with a request that changes it. Whichever comes first is finished before the other one is
 * judged.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GroupMoneyOverlapIntegrationTest {

  private static final long OWNER = 100L;
  private static final long ANNA = 200L;

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private GroupRepository groupRepository;
  @Autowired private GroupMemberRepository groupMemberRepository;
  @Autowired private ExpenseRepository expenseRepository;
  @Autowired private PaymentRepository paymentRepository;
  @Autowired private ActivityLogRepository activityLogRepository;
  @Autowired private GroupSimplificationSettingsRepository settingsRepository;
  @Autowired private PlatformTransactionManager transactionManager;

  @MockBean private UserClient userClient;

  private OverlappingRequests requests;
  private long groupId;

  @BeforeEach
  void setUp() {
    cleanUp();
    requests = new OverlappingRequests(mockMvc, transactionManager);
    groupId = createGroup("Flat");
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

  // --- The group is being deleted: a change to its money is refused ---

  @Test
  void anExpenseSentDuringTheDeletionIsRefused() throws Exception {
    assertThat(requests.statusOfSecond(deleteGroup(), addExpense(ANNA))).isEqualTo(404);
    assertThat(expenseRepository.countByGroupId(groupId)).isZero();
  }

  @Test
  void editingAnExpenseDuringTheDeletionIsRefused() throws Exception {
    long expenseId = created(addExpense(OWNER));

    int status =
        requests.statusOfSecond(
            deleteGroup(),
            as(
                OWNER,
                put("/expenses/" + expenseId),
                "{\"splitType\":\"EQUAL\",\"splits\":[{\"userId\":" + ANNA + "}]}"));

    assertThat(status).isEqualTo(404);
    assertNobodyOwesAnything();
  }

  @Test
  void deletingAnExpenseDuringTheDeletionIsRefused() throws Exception {
    long expenseId = created(addExpense(OWNER));

    assertThat(requests.statusOfSecond(deleteGroup(), as(OWNER, delete("/expenses/" + expenseId))))
        .isEqualTo(404);
    assertThat(expenseRepository.countByGroupId(groupId)).isEqualTo(1);
  }

  @Test
  void aPaymentSentDuringTheDeletionIsRefused() throws Exception {
    assertThat(requests.statusOfSecond(deleteGroup(), pay("/payments"))).isEqualTo(404);
    assertThat(paymentRepository.findAll()).isEmpty();
  }

  @Test
  void aPaymentOnTheGroupRouteDuringTheDeletionIsRefused() throws Exception {
    assertThat(requests.statusOfSecond(deleteGroup(), pay("/groups/" + groupId + "/payments")))
        .isEqualTo(404);
    assertThat(paymentRepository.findAll()).isEmpty();
  }

  @Test
  void aPaymentSplitOverGroupsIsRefusedAsAWholeWhenOneIsBeingDeleted() throws Exception {
    long otherGroupId = createGroup("Trip");

    assertThat(requests.statusOfSecond(deleteGroup(), paySplitOver(otherGroupId, groupId)))
        .isEqualTo(404);
    assertThat(paymentRepository.findAll()).isEmpty();
  }

  @Test
  void aPaymentCannotBeMovedIntoAGroupThatIsBeingDeleted() throws Exception {
    long paymentId = created(payDirectly());

    assertThat(requests.statusOfSecond(deleteGroup(), moveIntoGroup(paymentId))).isEqualTo(404);
    assertThat(paymentRepository.countByGroupId(groupId)).isZero();
  }

  // --- The money comes first: the deletion sees it and applies its normal rules ---

  @Test
  void aDeletionSeesAnExpenseThatIsBeingSaved() throws Exception {
    assertThat(requests.statusOfSecond(addExpense(ANNA), deleteGroup())).isEqualTo(400);
    assertGroupIsStillThere();
  }

  @Test
  void aDeletionSeesAPaymentThatIsBeingSaved() throws Exception {
    assertThat(requests.statusOfSecond(pay("/payments"), deleteGroup())).isEqualTo(400);
    assertGroupIsStillThere();
  }

  @Test
  void aDeletionSeesAPaymentThatIsBeingMovedIntoTheGroup() throws Exception {
    long paymentId = created(payDirectly());

    assertThat(requests.statusOfSecond(moveIntoGroup(paymentId), deleteGroup())).isEqualTo(400);
    assertGroupIsStillThere();
  }

  @Test
  void aDeletionWaitsForTheConfirmationThatSettlesTheGroup() throws Exception {
    created(addExpense(ANNA));
    long paymentId = created(pay("/payments"));

    int status =
        requests.statusOfSecond(
            as(OWNER, put("/payments/" + paymentId + "/confirm")), deleteGroup());

    assertThat(status).isEqualTo(204);
    assertNobodyOwesAnything();
  }

  // --- Leaving or being removed is decided on the same money ---

  @Test
  void anExpenseCannotIncludeSomeoneWhoIsLeaving() throws Exception {
    assertThat(requests.statusOfSecond(leave(), addExpense(ANNA))).isEqualTo(400);
    assertThat(expenseRepository.countByGroupId(groupId)).isZero();
  }

  @Test
  void aPaymentCannotIncludeSomeoneWhoIsLeaving() throws Exception {
    assertThat(requests.statusOfSecond(leave(), as(OWNER, post("/payments"), payment())))
        .isEqualTo(403);
    assertThat(paymentRepository.findAll()).isEmpty();
  }

  @Test
  void nobodyCanLeaveWhileAnExpenseWithThemIsBeingSaved() throws Exception {
    assertThat(requests.statusOfSecond(addExpense(ANNA), leave())).isEqualTo(400);
    assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, ANNA)).isTrue();
  }

  /** The page may still list someone who left in the meantime, without any overlap. */
  @Test
  void someoneWhoLeftKeepsTheirOldSharesButGetsNoNewOnes() throws Exception {
    long expenseId = created(addExpense(ANNA));
    long paymentId = created(pay("/payments"));
    mockMvc.perform(as(OWNER, put("/payments/" + paymentId + "/confirm")));
    mockMvc.perform(leave()).andExpect(status().isNoContent());

    mockMvc
        .perform(addExpense(ANNA))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.detail")
                .value("Everyone who shares the expense must be a member of the group"));
    mockMvc
        .perform(
            as(
                OWNER,
                put("/expenses/" + expenseId),
                "{\"description\":\"Rent May\",\"splitType\":\"EQUAL\",\"splits\":[{\"userId\":"
                    + ANNA
                    + "}]}"))
        .andExpect(status().isOk());
  }

  // --- Two payments over the same groups cannot block each other ---

  @Test
  void aPaymentSplitOverGroupsHoldsNoLaterGroupWhileItWaitsForAnEarlierOne() throws Exception {
    long laterGroupId = createGroup("Trip");

    int status =
        requests.statusWhenSentDuring(
            () -> groupRepository.findByIdWithLock(groupId),
            // Names the later group first. Were they locked in that order, the next line would wait
            // for this request while it waits for us.
            paySplitOver(laterGroupId, groupId),
            () -> groupRepository.findByIdWithLock(laterGroupId));

    assertThat(status).isEqualTo(201);
    assertThat(paymentRepository.findAll()).hasSize(2);
  }

  private void assertGroupIsStillThere() {
    assertThat(groupRepository.existsByIdAndActiveTrue(groupId)).isTrue();
  }

  private void assertNobodyOwesAnything() {
    BigDecimal shareOfAnna =
        expenseRepository
            .calculateTotalShareForUsersInGroups(List.of(ANNA), List.of(groupId))
            .stream()
            .map(share -> share.getTotal())
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    BigDecimal paidByAnna =
        paymentRepository.findByGroupId(groupId).stream()
            .map(payment -> payment.getAmount())
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    assertThat(shareOfAnna).isEqualByComparingTo(paidByAnna);
  }

  private long createGroup(String name) {
    Group group = Group.builder().name(name).createdBy(OWNER).active(true).build();
    group.addMember(GroupMember.builder().userId(OWNER).role(GroupRole.ADMIN).build());
    group.addMember(GroupMember.builder().userId(ANNA).role(GroupRole.MEMBER).build());
    return groupRepository.save(group).getId();
  }

  private long created(MockHttpServletRequestBuilder request) throws Exception {
    String body =
        mockMvc
            .perform(request)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return objectMapper.readTree(body).get("id").asLong();
  }

  private MockHttpServletRequestBuilder deleteGroup() {
    return as(OWNER, delete("/groups/" + groupId));
  }

  private MockHttpServletRequestBuilder leave() {
    return as(ANNA, delete("/groups/" + groupId + "/members/" + ANNA));
  }

  /** An expense of 40 that the owner paid and one person carries alone. */
  private MockHttpServletRequestBuilder addExpense(long carriedBy) {
    return as(
        OWNER,
        post("/groups/" + groupId + "/expenses"),
        """
        {"description":"Rent","amount":40,"paidBy":%d,"splitType":"EQUAL","splits":[{"userId":%d}]}
        """
            .formatted(OWNER, carriedBy));
  }

  private MockHttpServletRequestBuilder pay(String path) {
    return as(ANNA, post(path), payment());
  }

  private String payment() {
    return "{\"groupId\":%d,\"payerId\":%d,\"payeeId\":%d,\"amount\":40}"
        .formatted(groupId, ANNA, OWNER);
  }

  private MockHttpServletRequestBuilder payDirectly() {
    return as(
        ANNA,
        post("/payments/direct"),
        "{\"payerId\":%d,\"payeeId\":%d,\"amount\":40}".formatted(ANNA, OWNER));
  }

  private MockHttpServletRequestBuilder paySplitOver(long firstGroupId, long secondGroupId) {
    return as(
        ANNA,
        post("/payments"),
        """
        {"payerId":%d,"payeeId":%d,"amount":40,
         "allocations":[{"groupId":%d,"amount":20},{"groupId":%d,"amount":20}]}
        """
            .formatted(ANNA, OWNER, firstGroupId, secondGroupId));
  }

  private MockHttpServletRequestBuilder moveIntoGroup(long paymentId) {
    return as(
        ANNA,
        put("/payments/" + paymentId),
        "{\"amount\":40,\"allocations\":[{\"groupId\":%d,\"amount\":40}]}".formatted(groupId));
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
