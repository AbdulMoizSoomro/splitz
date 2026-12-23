package com.splitz.expense.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.dto.CreateSettlementRequest;
import com.splitz.expense.dto.SettlementDTO;
import com.splitz.expense.exception.PaymentRequestConflictException;
import com.splitz.expense.exception.UnauthorizedException;
import com.splitz.expense.lifecycle.PaymentLifecycle;
import com.splitz.expense.mapper.PaymentMapper;
import com.splitz.expense.model.Payment;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Owns request identity and response replay across all Payment creation routes.
 *
 * <p>The request key, every Payment, and the original response commit together. The unique database
 * key coordinates callers across processes: a competing insert waits for the first transaction,
 * then replays its response or takes over if it rolled back. No in-memory lock or durable
 * unfinished reservation can make retries duplicate or permanently block a Payment.
 */
@Service
@RequiredArgsConstructor
public class PaymentRecordingService {
  private final PaymentService paymentService;
  private final PaymentMapper paymentMapper;
  private final SharedSecurityAuthorizer authorizer;
  private final PaymentLifecycle paymentLifecycle;
  private final JdbcTemplate jdbc;
  private final ObjectMapper objectMapper;

  @Transactional
  public SettlementDTO recordPayments(CreateSettlementRequest request, String requestKey) {
    return record(
        Scope.GENERAL,
        null,
        request,
        requestKey,
        () -> paymentService.recordPayments(request).getFirst());
  }

  @Transactional
  public SettlementDTO recordGroupPayment(
      Long groupId, CreateSettlementRequest request, String requestKey) {
    return record(
        Scope.GROUP,
        groupId,
        request,
        requestKey,
        () -> paymentService.recordGroupPayment(groupId, request));
  }

  @Transactional
  public SettlementDTO recordDirectPayment(CreateSettlementRequest request, String requestKey) {
    return record(
        Scope.DIRECT, null, request, requestKey, () -> paymentService.recordDirectPayment(request));
  }

  private SettlementDTO record(
      Scope scope,
      Long scopedGroupId,
      CreateSettlementRequest request,
      String requestKey,
      Supplier<Payment> recording) {
    if (request == null) {
      throw new IllegalArgumentException("Payment request is required");
    }
    Long actorId = authorizer.getCurrentUserId();
    if (!paymentLifecycle.canCreate(
        actorId, request.getPayerId(), request.getPayeeId(), authorizer.isAdmin())) {
      throw new UnauthorizedException("You are not authorized to create this payment");
    }
    if (requestKey == null) {
      return paymentMapper.toSettlementDTO(recording.get());
    }
    if (requestKey.isBlank() || requestKey.length() > 128) {
      throw new IllegalArgumentException("Payment request key must contain 1 to 128 characters");
    }
    String fingerprint = fingerprint(scope, scopedGroupId, request);
    int claimed =
        jdbc.update(
            """
        INSERT INTO payment_recordings (actor_id, request_key, request_fingerprint)
        VALUES (?, ?, ?) ON CONFLICT DO NOTHING
        """,
            actorId,
            requestKey,
            fingerprint);
    if (claimed == 0) {
      StoredRecording stored =
          jdbc.queryForObject(
              """
          SELECT request_fingerprint, response_body FROM payment_recordings
          WHERE actor_id = ? AND request_key = ?
          """,
              (row, index) ->
                  new StoredRecording(
                      row.getString("request_fingerprint"), row.getString("response_body")),
              actorId,
              requestKey);
      if (stored == null || !fingerprint.equals(stored.fingerprint())) {
        throw new PaymentRequestConflictException();
      }
      try {
        return objectMapper.readValue(stored.responseBody(), SettlementDTO.class);
      } catch (JsonProcessingException ex) {
        throw new UncheckedIOException("Cannot read recorded Payment response", ex);
      }
    }
    SettlementDTO response = paymentMapper.toSettlementDTO(recording.get());
    jdbc.update(
        """
        UPDATE payment_recordings SET response_body = ? WHERE actor_id = ? AND request_key = ?
        """,
        serialize(response),
        actorId,
        requestKey);
    return response;
  }

  private String fingerprint(Scope scope, Long scopedGroupId, CreateSettlementRequest request) {
    List<AllocationFingerprint> allocations =
        request.getAllocations() == null
            ? List.of()
            : request.getAllocations().stream()
                .map(
                    allocation ->
                        allocation == null
                            ? null
                            : new AllocationFingerprint(
                                allocation.getGroupId(), amount(allocation.getAmount())))
                .toList();
    String canonical =
        serialize(
            new RequestFingerprint(
                scope,
                scopedGroupId,
                request.getPayerId(),
                request.getPayeeId(),
                amount(request.getAmount()),
                request.getGroupId(),
                allocations));
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256")
                  .digest(canonical.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException("SHA-256 is required for Payment request identity", ex);
    }
  }

  private String amount(BigDecimal value) {
    return value == null ? null : value.stripTrailingZeros().toPlainString();
  }

  private String serialize(Object value) {
    try {
      return objectMapper.writeValueAsString(value);
    } catch (JsonProcessingException ex) {
      throw new UncheckedIOException("Cannot record Payment response", ex);
    }
  }

  private enum Scope {
    GENERAL,
    GROUP,
    DIRECT
  }

  private record AllocationFingerprint(Long groupId, String amount) {}

  private record RequestFingerprint(
      Scope scope,
      Long scopedGroupId,
      Long payerId,
      Long payeeId,
      String amount,
      Long groupId,
      List<AllocationFingerprint> allocations) {}

  private record StoredRecording(String fingerprint, String responseBody) {}
}
