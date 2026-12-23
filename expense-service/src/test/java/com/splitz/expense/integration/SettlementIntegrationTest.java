package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.dto.CreateSettlementRequest;
import com.splitz.expense.model.Group;
import com.splitz.expense.model.GroupMember;
import com.splitz.expense.model.GroupRole;
import com.splitz.expense.model.Payment;
import com.splitz.expense.model.PaymentType;
import com.splitz.expense.model.SettlementStatus;
import com.splitz.expense.repository.GroupMemberRepository;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.PaymentRepository;
import com.splitz.expense.service.PaymentService;
import com.splitz.security.JwtUtil;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public class SettlementIntegrationTest {

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Autowired private JwtUtil jwtUtil;

  @Autowired private GroupRepository groupRepository;

  @Autowired private GroupMemberRepository groupMemberRepository;

  @Autowired private PaymentRepository paymentRepository;

  @Autowired private PaymentService paymentService;

  @Autowired private org.springframework.transaction.PlatformTransactionManager transactionManager;

  private Group group;
  private String payerToken;
  private String payeeToken;
  private String strangerToken;
  private Long payerId = 101L;
  private Long payeeId = 102L;
  private Long strangerId = 103L;

  @BeforeEach
  void setUp() {
    group =
        groupRepository.save(
            Group.builder().name("Test Group").createdBy(payerId).active(true).build());
    groupMemberRepository.save(
        GroupMember.builder().group(group).userId(payerId).role(GroupRole.ADMIN).build());
    groupMemberRepository.save(
        GroupMember.builder().group(group).userId(payeeId).role(GroupRole.MEMBER).build());

    payerToken = tokenFor(payerId);
    payeeToken = tokenFor(payeeId);
    strangerToken = tokenFor(strangerId);
  }

  private String tokenFor(Long userId) {
    var user =
        org.springframework.security.core.userdetails.User.withUsername(userId.toString())
            .password("")
            .authorities(List.of())
            .build();
    return "Bearer " + jwtUtil.generateToken(user);
  }

  @AfterEach
  void tearDown() {
    paymentRepository.deleteAll();
    groupMemberRepository.deleteAll();
    groupRepository.deleteAll();
  }

  @Test
  void laterMembershipFailureLeavesNoPayments() throws Exception {
    Group otherGroup =
        groupRepository.save(
            Group.builder().name("Missing payee").createdBy(payerId).active(true).build());
    groupMemberRepository.save(
        GroupMember.builder().group(otherGroup).userId(payerId).role(GroupRole.ADMIN).build());
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("50.00"))
            .allocations(
                List.of(
                    CreateSettlementRequest.Allocation.builder()
                        .groupId(group.getId())
                        .amount(new BigDecimal("30.00"))
                        .build(),
                    CreateSettlementRequest.Allocation.builder()
                        .groupId(otherGroup.getId())
                        .amount(new BigDecimal("20.00"))
                        .build()))
            .build();

    mockMvc
        .perform(
            post("/settlements")
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isForbidden());

    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isEmpty());
  }

  @Test
  @WithMockUser(username = "101")
  void allocationTotalsMustMatchRequestedAmount() {
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("50.00"))
            .allocations(
                List.of(
                    CreateSettlementRequest.Allocation.builder()
                        .groupId(group.getId())
                        .amount(new BigDecimal("30.00"))
                        .build(),
                    CreateSettlementRequest.Allocation.builder()
                        .amount(new BigDecimal("10.00"))
                        .build()))
            .build();

    assertThatThrownBy(() -> paymentService.recordPayments(request))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("sum");
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).isEmpty();
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"0.00", "-1.00", "0.005"})
  @WithMockUser(username = "101")
  void invalidAllocationAmountsAreRejectedWithoutPayments(String invalidAmount) {
    BigDecimal amount = invalidAmount == null ? null : new BigDecimal(invalidAmount);
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("50.00"))
            .allocations(
                List.of(
                    CreateSettlementRequest.Allocation.builder()
                        .groupId(group.getId())
                        .amount(
                            amount == null
                                ? new BigDecimal("50.00")
                                : new BigDecimal("50.00").subtract(amount))
                        .build(),
                    CreateSettlementRequest.Allocation.builder().amount(amount).build()))
            .build();

    assertThatThrownBy(() -> paymentService.recordPayments(request))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).isEmpty();
  }

  @Test
  @WithMockUser(username = "101")
  void groupIdAndExplicitAllocationsCannotBeCombined() {
    CreateSettlementRequest request = allocatedRequest(List.of(allocation(null, "50.00")), "50.00");
    request.setGroupId(group.getId());

    assertThatThrownBy(() -> paymentService.recordPayments(request))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).isEmpty();
  }

  @Test
  @WithMockUser(username = "101")
  void nullAllocationIsRejectedWithoutPayments() {
    CreateSettlementRequest request =
        allocatedRequest(Arrays.asList(allocation(group.getId(), "50.00"), null), "50.00");

    assertThatThrownBy(() -> paymentService.recordPayments(request))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).isEmpty();
  }

  @Test
  @WithMockUser(username = "101")
  void persistenceFailureRollsBackEarlierAllocations() {
    CreateSettlementRequest request =
        allocatedRequest(
            List.of(allocation(group.getId(), "30.00"), allocation(null, "100000000000000000.00")),
            "100000000000000030.00");

    assertThatThrownBy(() -> paymentService.recordPayments(request))
        .isInstanceOf(DataIntegrityViolationException.class);
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).isEmpty();
  }

  @Test
  @WithMockUser(username = "101")
  void mixedAllocationsAreRecordedInOrderAndRemainRetrievable() {
    Group otherGroup =
        groupRepository.save(
            Group.builder().name("Second Group").createdBy(payerId).active(true).build());
    groupMemberRepository.save(
        GroupMember.builder().group(otherGroup).userId(payerId).role(GroupRole.ADMIN).build());
    groupMemberRepository.save(
        GroupMember.builder().group(otherGroup).userId(payeeId).role(GroupRole.MEMBER).build());
    CreateSettlementRequest request =
        allocatedRequest(
            List.of(
                allocation(group.getId(), "30.00"),
                allocation(otherGroup.getId(), "15.00"),
                allocation(null, "5.00")),
            "50.00");

    List<Payment> payments = paymentService.recordPayments(request);

    assertThat(payments).hasSize(3);
    assertThat(payments)
        .extracting(Payment::getType)
        .containsExactly(PaymentType.GROUP, PaymentType.GROUP, PaymentType.DIRECT);
    assertThat(payments)
        .extracting(Payment::getGroupId)
        .containsExactly(group.getId(), otherGroup.getId(), null);
    assertThat(payments)
        .extracting(Payment::getAmount)
        .containsExactly(new BigDecimal("30.00"), new BigDecimal("15.00"), new BigDecimal("5.00"));
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).hasSize(3);
    for (Payment payment : payments) {
      Payment retrieved = paymentService.getPaymentById(payment.getId());
      assertThat(retrieved.getStatus()).isEqualTo(SettlementStatus.MARKED_PAID);
      assertThat(retrieved.getMarkedPaidAt()).isNotNull();
    }
  }

  @Test
  void mixedAllocationsAcceptDirectGroupIdAndKeepLegacyResponse() throws Exception {
    CreateSettlementRequest request =
        allocatedRequest(
            List.of(allocation(group.getId(), "30.00"), allocation(null, "20.00")), "50.00");
    mockMvc
        .perform(
            post("/payments")
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.type").value("GROUP"))
        .andExpect(jsonPath("$.amount").value(30.00));
    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(2));
  }

  @Test
  @WithMockUser(username = "102")
  void payeeRecordingCompletesEveryAllocation() {
    List<Payment> payments =
        paymentService.recordPayments(
            allocatedRequest(
                List.of(allocation(group.getId(), "30.00"), allocation(null, "20.00")), "50.00"));

    assertThat(payments).hasSize(2);
    assertThat(payments)
        .allSatisfy(
            payment -> {
              assertThat(payment.getStatus()).isEqualTo(SettlementStatus.COMPLETED);
              assertThat(payment.getMarkedPaidAt()).isNull();
              assertThat(payment.getSettledAt()).isNotNull();
            });
  }

  @Test
  @WithMockUser(username = "103")
  void recordingInterfaceRejectsNonParticipantsBeforeCreatingPayments() throws Exception {
    assertThatThrownBy(
            () ->
                paymentService.recordPayments(
                    allocatedRequest(
                        List.of(allocation(group.getId(), "30.00"), allocation(null, "20.00")),
                        "50.00")))
        .isInstanceOf(com.splitz.expense.exception.UnauthorizedException.class);

    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments").with(user("101")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isEmpty());
  }

  @ParameterizedTest
  @ValueSource(strings = {"/settlements", "/payments"})
  void mismatchedTotalsReturnBadRequestAndNoPayments(String path) throws Exception {
    CreateSettlementRequest request =
        allocatedRequest(
            List.of(allocation(group.getId(), "30.00"), allocation(null, "10.00")), "50.00");
    mockMvc
        .perform(
            post(path)
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isEmpty());
  }

  @Test
  @WithMockUser(username = "101")
  void absentOrEmptyAllocationsRecordOneDirectPayment() {
    for (List<CreateSettlementRequest.Allocation> allocations :
        Arrays.asList(null, List.<CreateSettlementRequest.Allocation>of())) {
      List<Payment> payments =
          paymentService.recordPayments(allocatedRequest(allocations, "50.00"));
      assertThat(payments)
          .singleElement()
          .satisfies(
              payment -> {
                assertThat(payment.getType()).isEqualTo(PaymentType.DIRECT);
                assertThat(payment.getGroupId()).isNull();
                assertThat(payment.getAmount()).isEqualByComparingTo("50.00");
              });
    }
    assertThat(paymentService.getPaymentsBetweenUsers(payerId, payeeId)).hasSize(2);
  }

  @ParameterizedTest
  @ValueSource(strings = {"/payments/direct", "/groups/%d/payments"})
  void scopedEndpointsRejectExplicitAllocations(String pathTemplate) throws Exception {
    CreateSettlementRequest request =
        allocatedRequest(
            List.of(allocation(group.getId(), "30.00"), allocation(null, "10.00")), "50.00");
    mockMvc
        .perform(
            post(pathTemplate.formatted(group.getId()))
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isEmpty());
  }

  @ParameterizedTest
  @ValueSource(strings = {"/payments/direct", "/groups/%d/payments"})
  void scopedEndpointsRejectConflictingGroupId(String pathTemplate) throws Exception {
    CreateSettlementRequest request = allocatedRequest(null, "50.00");
    request.setGroupId(group.getId() + 1000000);
    mockMvc
        .perform(
            post(pathTemplate.formatted(group.getId()))
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isEmpty());
  }

  @ParameterizedTest
  @ValueSource(strings = {"/payments/direct", "/groups/%d/payments"})
  void scopedEndpointsStillRecordSinglePayments(String pathTemplate) throws Exception {
    CreateSettlementRequest request = allocatedRequest(List.of(), "50.00");
    mockMvc
        .perform(
            post(pathTemplate.formatted(group.getId()))
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.type").value(pathTemplate.contains("groups") ? "GROUP" : "DIRECT"))
        .andExpect(jsonPath("$.amount").value(50.00));
    mockMvc
        .perform(
            get("/users/" + payerId + "/friendships/" + payeeId + "/payments")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1));
  }

  private CreateSettlementRequest allocatedRequest(
      List<CreateSettlementRequest.Allocation> allocations, String amount) {
    return CreateSettlementRequest.builder()
        .payerId(payerId)
        .payeeId(payeeId)
        .amount(new BigDecimal(amount))
        .allocations(allocations)
        .build();
  }

  private CreateSettlementRequest.Allocation allocation(Long groupId, String amount) {
    return CreateSettlementRequest.Allocation.builder()
        .groupId(groupId)
        .amount(new BigDecimal(amount))
        .build();
  }

  @Test
  void testSettlementLifecycle() throws Exception {
    // 1. Create Settlement (by Payer)
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .groupId(group.getId())
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("50.00"))
            .build();

    String response =
        mockMvc
            .perform(
                post("/settlements")
                    .header("Authorization", payerToken)
                    .contentType(APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("MARKED_PAID"))
            .andExpect(jsonPath("$.markedPaidAt").isNotEmpty())
            .andReturn()
            .getResponse()
            .getContentAsString();

    Long settlementId = objectMapper.readTree(response).get("id").asLong();

    // 2. Confirm (by Payee)
    mockMvc
        .perform(
            put("/settlements/" + settlementId + "/confirm").header("Authorization", payeeToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("COMPLETED"));

    // 3. Verify in DB
    Payment settlement = paymentRepository.findById(settlementId).orElseThrow();
    assertThat(settlement.getStatus()).isEqualTo(SettlementStatus.COMPLETED);
    assertThat(settlement.getSettledAt()).isNotNull();
  }

  @Test
  void testGetSettlementByNonParticipantReturnsForbidden() throws Exception {
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .groupId(group.getId())
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("50.00"))
            .build();

    String response =
        mockMvc
            .perform(
                post("/settlements")
                    .header("Authorization", payerToken)
                    .contentType(APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    Long settlementId = objectMapper.readTree(response).get("id").asLong();

    mockMvc
        .perform(get("/settlements/" + settlementId).header("Authorization", strangerToken))
        .andExpect(status().isForbidden());
  }

  @Test
  void testGetNonExistentSettlementReturnsNotFound() throws Exception {
    mockMvc
        .perform(get("/settlements/999999").header("Authorization", payerToken))
        .andExpect(status().isNotFound());
  }

  @Test
  void testUnauthorizedMarkAsPaid() throws Exception {
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .groupId(group.getId())
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("50.00"))
            .build();

    String response =
        mockMvc
            .perform(
                post("/settlements")
                    .header("Authorization", payerToken)
                    .contentType(APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    Long settlementId = objectMapper.readTree(response).get("id").asLong();

    // Payee tries to mark as paid
    mockMvc
        .perform(
            put("/settlements/" + settlementId + "/mark-paid").header("Authorization", payeeToken))
        .andExpect(status().isForbidden());
  }

  @Test
  void testGetSettlementsByGroup() throws Exception {
    // 1. Create a settlement
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .groupId(group.getId())
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("30.00"))
            .build();

    mockMvc
        .perform(
            post("/settlements")
                .header("Authorization", payerToken)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated());

    // 2. Fetch group settlements
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                    "/groups/" + group.getId() + "/settlements")
                .header("Authorization", payerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isArray())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].payerId").value(payerId))
        .andExpect(jsonPath("$[0].payeeId").value(payeeId))
        .andExpect(jsonPath("$[0].amount").value(30.00))
        .andExpect(jsonPath("$[0].groupId").value(group.getId()));
  }

  @Test
  void testDirectPaymentLifecycle() throws Exception {
    CreateSettlementRequest request =
        CreateSettlementRequest.builder()
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(new BigDecimal("25.00"))
            .build();

    String response =
        mockMvc
            .perform(
                post("/payments/direct")
                    .header("Authorization", payerToken)
                    .contentType(APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.type").value("DIRECT"))
            .andExpect(jsonPath("$.status").value("MARKED_PAID"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    Long paymentId = objectMapper.readTree(response).get("id").asLong();

    Payment payment = paymentRepository.findById(paymentId).orElseThrow();
    assertThat(payment.getType()).isEqualTo(PaymentType.DIRECT);
    assertThat(payment.getGroupId()).isNull();
  }

  private String keyedPayment(
      String path, String key, String token, CreateSettlementRequest request) throws Exception {
    return mockMvc
        .perform(
            post(path)
                .header("Authorization", token)
                .header("Idempotency-Key", key)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private CreateSettlementRequest directRequest(String amount) {
    return CreateSettlementRequest.builder()
        .payerId(payerId)
        .payeeId(payeeId)
        .amount(new BigDecimal(amount))
        .build();
  }

  @Test
  void aliasesReplayOriginalResponseAndNormalizeAmountScale() throws Exception {
    String key = java.util.UUID.randomUUID().toString();
    String original = keyedPayment("/settlements", key, payerToken, directRequest("50.0"));
    long id = objectMapper.readTree(original).get("id").asLong();
    mockMvc
        .perform(put("/payments/" + id + "/confirm").header("Authorization", payeeToken))
        .andExpect(status().isOk());
    String replay = keyedPayment("/payments", key, payerToken, directRequest("50.00"));
    assertThat(objectMapper.readTree(replay)).isEqualTo(objectMapper.readTree(original));
    assertThat(paymentRepository.findAll()).hasSize(1);
    assertThat(paymentRepository.findById(id).orElseThrow().getStatus())
        .isEqualTo(SettlementStatus.COMPLETED);
  }

  @Test
  void keysBelongToAuthenticatedActor() throws Exception {
    String key = java.util.UUID.randomUUID().toString();
    String first = keyedPayment("/payments/direct", key, payerToken, directRequest("10"));
    String second = keyedPayment("/payments/direct", key, payeeToken, directRequest("10"));
    assertThat(objectMapper.readTree(first).get("id"))
        .isNotEqualTo(objectMapper.readTree(second).get("id"));
    assertThat(paymentRepository.findAll()).hasSize(2);
  }

  @Test
  void scopedEndpointsReplayButChangedScopeConflicts() throws Exception {
    String key = java.util.UUID.randomUUID().toString();
    String path = "/groups/" + group.getId() + "/payments";
    String original = keyedPayment(path, key, payerToken, directRequest("10"));
    assertThat(keyedPayment(path, key, payerToken, directRequest("10"))).isEqualTo(original);
    mockMvc
        .perform(
            post("/payments/direct")
                .header("Authorization", payerToken)
                .header("Idempotency-Key", key)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(directRequest("10"))))
        .andExpect(status().isConflict());
    assertThat(paymentRepository.findAll()).hasSize(1);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        " ",
        "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
      })
  void invalidKeysDoNotCreatePayments(String key) throws Exception {
    mockMvc
        .perform(
            post("/payments")
                .header("Authorization", payerToken)
                .header("Idempotency-Key", key)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(directRequest("10"))))
        .andExpect(status().isBadRequest());
    assertThat(paymentRepository.findAll()).isEmpty();
  }

  @Test
  void failedBatchReleasesItsKeyForRetry() throws Exception {
    String key = java.util.UUID.randomUUID().toString();
    var request = directRequest("20");
    request.setAllocations(
        List.of(
            CreateSettlementRequest.Allocation.builder().amount(new BigDecimal("10")).build(),
            CreateSettlementRequest.Allocation.builder()
                .groupId(group.getId())
                .amount(new BigDecimal("10"))
                .build()));
    groupMemberRepository.deleteAll(
        groupMemberRepository.findAll().stream()
            .filter(member -> member.getUserId().equals(payeeId))
            .toList());
    mockMvc
        .perform(
            post("/payments")
                .header("Authorization", payerToken)
                .header("Idempotency-Key", key)
                .contentType(APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isForbidden());
    assertThat(paymentRepository.findAll()).isEmpty();
    groupMemberRepository.save(
        GroupMember.builder().group(group).userId(payeeId).role(GroupRole.MEMBER).build());
    String result = keyedPayment("/payments", key, payerToken, request);
    assertThat(keyedPayment("/payments", key, payerToken, request)).isEqualTo(result);
    assertThat(paymentRepository.findAll()).hasSize(2);
  }

  @Test
  void concurrentRetryWaitsForUncommittedRecordingAndReplaysIt() throws Exception {
    String key = java.util.UUID.randomUUID().toString();
    var request = directRequest("10");
    var recorded = new java.util.concurrent.CountDownLatch(1);
    var release = new java.util.concurrent.CountDownLatch(1);
    var retryStarted = new java.util.concurrent.CountDownLatch(1);
    var executor = java.util.concurrent.Executors.newFixedThreadPool(2);
    try {
      var first =
          executor.submit(
              () ->
                  new org.springframework.transaction.support.TransactionTemplate(
                          transactionManager)
                      .execute(
                          transaction -> {
                            try {
                              String response = keyedPayment("/payments", key, payerToken, request);
                              recorded.countDown();
                              if (!release.await(10, java.util.concurrent.TimeUnit.SECONDS))
                                throw new IllegalStateException("Commit gate timed out");
                              return response;
                            } catch (Exception ex) {
                              throw new RuntimeException(ex);
                            }
                          }));
      assertThat(recorded.await(10, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
      var retry =
          executor.submit(
              () -> {
                retryStarted.countDown();
                return keyedPayment("/payments", key, payerToken, request);
              });
      assertThat(retryStarted.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
      assertThatThrownBy(() -> retry.get(300, java.util.concurrent.TimeUnit.MILLISECONDS))
          .isInstanceOf(java.util.concurrent.TimeoutException.class);
      release.countDown();
      assertThat(retry.get(10, java.util.concurrent.TimeUnit.SECONDS))
          .isEqualTo(first.get(10, java.util.concurrent.TimeUnit.SECONDS));
      assertThat(paymentRepository.findAll()).hasSize(1);
    } finally {
      release.countDown();
      executor.shutdownNow();
      assertThat(executor.awaitTermination(10, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
    }
  }
}
