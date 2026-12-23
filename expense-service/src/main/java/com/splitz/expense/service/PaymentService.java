package com.splitz.expense.service;

import com.splitz.expense.dto.CreateSettlementRequest;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.exception.UnauthorizedException;
import com.splitz.expense.governance.GroupGovernance;
import com.splitz.expense.lifecycle.PaymentLifecycle;
import com.splitz.expense.model.Payment;
import com.splitz.expense.model.PaymentType;
import com.splitz.expense.repository.GroupRepository;
import com.splitz.expense.repository.PaymentRepository;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class PaymentService {

  private final PaymentRepository paymentRepository;
  private final GroupRepository groupRepository;
  private final SharedSecurityAuthorizer splitzAuthorizer;
  private final PaymentLifecycle paymentLifecycle;
  private final GroupGovernance groupGovernance;

  @Transactional
  public Payment createGroupPayment(
      Long groupId, Long payerId, Long payeeId, BigDecimal amount, String notes) {
    if (groupId == null) {
      throw new IllegalArgumentException("Group ID is required for in-group payments");
    }
    validateAmountAndParties(payerId, payeeId, amount);

    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    boolean admin = splitzAuthorizer.isAdmin();
    if (!paymentLifecycle.canCreate(currentUserId, payerId, payeeId, admin)) {
      throw new UnauthorizedException("You are not authorized to create this payment");
    }

    groupRepository.lockForMoneyChange(List.of(groupId));
    groupGovernance.assertIsMember(groupId, payerId);
    groupGovernance.assertIsMember(groupId, payeeId);

    PaymentLifecycle.InitialState initialState =
        paymentLifecycle.initialState(currentUserId, payerId, payeeId, LocalDateTime.now());

    Payment payment =
        Payment.builder()
            .type(PaymentType.GROUP)
            .groupId(groupId)
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(amount)
            .notes(notes)
            .status(initialState.getStatus())
            .markedPaidAt(initialState.getMarkedPaidAt())
            .settledAt(initialState.getSettledAt())
            .build();

    return paymentRepository.save(payment);
  }

  @Transactional
  public Payment createDirectPayment(Long payerId, Long payeeId, BigDecimal amount, String notes) {
    validateAmountAndParties(payerId, payeeId, amount);

    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    boolean admin = splitzAuthorizer.isAdmin();
    if (!paymentLifecycle.canCreate(currentUserId, payerId, payeeId, admin)) {
      throw new UnauthorizedException("You are not authorized to create this payment");
    }

    PaymentLifecycle.InitialState initialState =
        paymentLifecycle.initialState(currentUserId, payerId, payeeId, LocalDateTime.now());

    Payment payment =
        Payment.builder()
            .type(PaymentType.DIRECT)
            .groupId(null)
            .payerId(payerId)
            .payeeId(payeeId)
            .amount(amount)
            .notes(notes)
            .status(initialState.getStatus())
            .markedPaidAt(initialState.getMarkedPaidAt())
            .settledAt(initialState.getSettledAt())
            .build();

    return paymentRepository.save(payment);
  }

  /** Keeps a Group-scoped recording from silently discarding incompatible request fields. */
  @Transactional
  public Payment recordGroupPayment(Long groupId, CreateSettlementRequest request) {
    assertSinglePaymentRequest(request);
    if (request.getGroupId() != null && !request.getGroupId().equals(groupId)) {
      throw new IllegalArgumentException("Request Group ID must match the Payment's Group");
    }
    return createGroupPayment(
        groupId, request.getPayerId(), request.getPayeeId(), request.getAmount(), null);
  }

  /** Keeps a DIRECT recording from silently discarding Group scope or allocations. */
  @Transactional
  public Payment recordDirectPayment(CreateSettlementRequest request) {
    assertSinglePaymentRequest(request);
    if (request.getGroupId() != null) {
      throw new IllegalArgumentException("A DIRECT Payment cannot specify a Group ID");
    }
    return createDirectPayment(
        request.getPayerId(), request.getPayeeId(), request.getAmount(), null);
  }

  private void assertSinglePaymentRequest(CreateSettlementRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Payment request is required");
    }
    if (request.getAllocations() != null && !request.getAllocations().isEmpty()) {
      throw new IllegalArgumentException("Explicit Settlement Allocations require batch recording");
    }
  }

  /**
   * Records one Payment, or one per explicit Settlement Allocation, in a single transaction.
   *
   * <p>Amounts must be positive and exactly representable with two decimal places. Explicit
   * allocations must sum to the requested amount and cannot accompany a top-level Group ID. A null
   * allocation Group ID selects DIRECT recording. Authorization or persistence failures roll back
   * the whole request.
   *
   * @return a non-empty list of Payments in allocation order; single recording returns one Payment
   */
  @Transactional
  public List<Payment> recordPayments(CreateSettlementRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Payment request is required");
    }
    validateAmountAndParties(request.getPayerId(), request.getPayeeId(), request.getAmount());
    if (request.getGroupId() != null
        && request.getAllocations() != null
        && !request.getAllocations().isEmpty()) {
      throw new IllegalArgumentException("Use either Group ID or Settlement Allocations, not both");
    }
    if (request.getGroupId() != null) {
      return List.of(
          createGroupPayment(
              request.getGroupId(),
              request.getPayerId(),
              request.getPayeeId(),
              request.getAmount(),
              null));
    }
    if (request.getAllocations() == null || request.getAllocations().isEmpty()) {
      return List.of(
          createDirectPayment(
              request.getPayerId(), request.getPayeeId(), request.getAmount(), null));
    }
    BigDecimal total = BigDecimal.ZERO;
    for (CreateSettlementRequest.Allocation allocation : request.getAllocations()) {
      if (allocation == null) {
        throw new IllegalArgumentException("Settlement Allocation is required");
      }
      validateAmountAndParties(request.getPayerId(), request.getPayeeId(), allocation.getAmount());
      total = total.add(allocation.getAmount());
    }
    if (total.compareTo(request.getAmount()) != 0) {
      throw new IllegalArgumentException("Settlement Allocations must sum to the Payment amount");
    }
    groupRepository.lockForMoneyChange(
        request.getAllocations().stream()
            .map(CreateSettlementRequest.Allocation::getGroupId)
            .toList());
    List<Payment> payments = new ArrayList<>();
    for (CreateSettlementRequest.Allocation allocation : request.getAllocations()) {
      payments.add(
          allocation.getGroupId() == null
              ? createDirectPayment(
                  request.getPayerId(), request.getPayeeId(), allocation.getAmount(), null)
              : createGroupPayment(
                  allocation.getGroupId(),
                  request.getPayerId(),
                  request.getPayeeId(),
                  allocation.getAmount(),
                  null));
    }
    return payments;
  }

  @Transactional
  public Payment markAsPaid(Long paymentId) {
    Payment payment = findPaymentForChange(paymentId, null);

    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    paymentLifecycle.markAsPaid(
        payment, currentUserId, splitzAuthorizer.isAdmin(), LocalDateTime.now());

    return paymentRepository.save(payment);
  }

  @Transactional
  public Payment confirmPayment(Long paymentId) {
    Payment payment = findPaymentForChange(paymentId, null);

    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    paymentLifecycle.confirm(
        payment, currentUserId, splitzAuthorizer.isAdmin(), LocalDateTime.now());

    return paymentRepository.save(payment);
  }

  @Transactional(readOnly = true)
  public Payment getPaymentById(Long id) {
    Payment payment =
        paymentRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Payment not found with id: " + id));

    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    if (!paymentLifecycle.isParticipant(payment, currentUserId, splitzAuthorizer.isAdmin())) {
      throw new UnauthorizedException("You are not authorized to view this payment");
    }

    return payment;
  }

  @Transactional(readOnly = true)
  public List<Payment> getPaymentsBetweenUsers(Long userId1, Long userId2) {
    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    if (!paymentLifecycle.canViewBetween(
        currentUserId, userId1, userId2, splitzAuthorizer.isAdmin())) {
      throw new UnauthorizedException("You are not authorized to view these payments");
    }
    return paymentRepository.findBetweenUsers(userId1, userId2);
  }

  @Transactional(readOnly = true)
  public List<Payment> getPaymentsByGroup(Long groupId) {
    return paymentRepository.findByGroupId(groupId);
  }

  @Transactional
  public Payment updatePayment(
      Long paymentId,
      BigDecimal newAmount,
      List<CreateSettlementRequest.Allocation> newAllocations) {
    Long newGroupId =
        newAllocations == null || newAllocations.isEmpty()
            ? null
            : newAllocations.get(0).getGroupId();
    Payment payment = findPaymentForChange(paymentId, newGroupId);

    Long currentUserId = splitzAuthorizer.getCurrentUserId();
    paymentLifecycle.assertUpdateAllowed(payment, currentUserId, splitzAuthorizer.isAdmin());

    if (newAmount != null && newAmount.compareTo(BigDecimal.ZERO) > 0) {
      payment.setAmount(newAmount);
    }

    if (newGroupId != null) {
      groupGovernance.assertIsMember(newGroupId, payment.getPayerId());
      groupGovernance.assertIsMember(newGroupId, payment.getPayeeId());
      payment.setType(PaymentType.GROUP);
      payment.setGroupId(newGroupId);
    }

    return paymentRepository.save(payment);
  }

  /** Loads a payment to change it, and locks it, its group and the group it may move to. */
  private Payment findPaymentForChange(Long paymentId, Long newGroupId) {
    Payment payment =
        paymentRepository
            .findByIdWithLock(paymentId)
            .orElseThrow(
                () -> new ResourceNotFoundException("Payment not found with id: " + paymentId));
    groupRepository.lockForMoneyChange(Arrays.asList(payment.getGroupId(), newGroupId));
    return payment;
  }

  private void validateAmountAndParties(Long payerId, Long payeeId, BigDecimal amount) {
    if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
      throw new IllegalArgumentException("Payment amount must be positive");
    }
    if (amount.stripTrailingZeros().scale() > 2) {
      throw new IllegalArgumentException("Payment amount must use at most two decimal places");
    }
    if (payerId == null || payeeId == null) {
      throw new IllegalArgumentException("Payer and payee are required");
    }
    if (payerId.equals(payeeId)) {
      throw new IllegalArgumentException("Payer and payee cannot be the same user");
    }
  }
}
