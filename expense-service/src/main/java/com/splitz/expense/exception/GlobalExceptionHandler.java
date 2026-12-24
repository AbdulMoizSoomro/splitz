package com.splitz.expense.exception;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Objects;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  @ExceptionHandler(PaymentRequestConflictException.class)
  public ProblemDetail handlePaymentRequestConflict(PaymentRequestConflictException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
    problem.setTitle("Payment Request Conflict");
    return problem;
  }

  @ExceptionHandler(ResourceNotFoundException.class)
  public ProblemDetail handleResourceNotFoundException(
      ResourceNotFoundException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
    problem.setTitle("Resource Not Found");
    problem.setDetail(ex.getMessage());
    problem.setType(
        Objects.requireNonNull(create("https://example.com/errors/resource-not-found")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(InactiveInviteException.class)
  public ProblemDetail handleInactiveInviteException(
      InactiveInviteException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.GONE);
    problem.setTitle("Invite Link No Longer Works");
    problem.setDetail(ex.getMessage());
    problem.setType(Objects.requireNonNull(create("https://example.com/errors/inactive-invite")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(AccessDeniedException.class)
  public ProblemDetail handleAccessDeniedException(
      AccessDeniedException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.FORBIDDEN);
    problem.setTitle("Access Denied");
    problem.setDetail(ex.getMessage());
    problem.setType(Objects.requireNonNull(create("https://example.com/errors/access-denied")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(UnauthorizedException.class)
  public ProblemDetail handleUnauthorizedException(
      UnauthorizedException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.FORBIDDEN);
    problem.setTitle("Forbidden");
    problem.setDetail(ex.getMessage());
    problem.setType(Objects.requireNonNull(create("https://example.com/errors/forbidden")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ProblemDetail handleValidationException(
      MethodArgumentNotValidException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
    problem.setTitle("Validation Error");
    String detail =
        ex.getBindingResult().getFieldErrors().stream()
            .map(error -> error.getField() + ": " + error.getDefaultMessage())
            .collect(Collectors.joining(", "));
    problem.setDetail(detail);
    problem.setType(Objects.requireNonNull(create("https://example.com/errors/validation-error")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(IllegalArgumentException.class)
  public ProblemDetail handleIllegalArgumentException(
      IllegalArgumentException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
    problem.setTitle("Invalid Request");
    problem.setDetail(ex.getMessage());
    problem.setType(Objects.requireNonNull(create("https://example.com/errors/invalid-request")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(IllegalStateException.class)
  public ProblemDetail handleIllegalStateException(
      IllegalStateException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
    problem.setTitle("Invalid Request State");
    problem.setDetail(ex.getMessage());
    problem.setType(
        Objects.requireNonNull(create("https://example.com/errors/invalid-request-state")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(UserServiceUnavailableException.class)
  public ProblemDetail handleUserServiceUnavailableException(
      UserServiceUnavailableException ex, HttpServletRequest request) {
    // The cause names the internal URL, so it goes to the log and never into the response.
    log.warn("user-service unavailable during request {}", request.getRequestURI(), ex);
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.SERVICE_UNAVAILABLE);
    problem.setTitle("User Service Unavailable");
    problem.setDetail(ex.getMessage());
    problem.setType(
        Objects.requireNonNull(create("https://example.com/errors/user-service-unavailable")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  @ExceptionHandler(Exception.class)
  public ProblemDetail handleGlobalException(Exception ex, HttpServletRequest request) {
    log.error(
        "Unexpected error processing request {}: {}", request.getRequestURI(), ex.getMessage(), ex);
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
    problem.setTitle("Internal Server Error");
    problem.setDetail(ex.getMessage());
    problem.setType(
        Objects.requireNonNull(create("https://example.com/errors/internal-server-error")));
    problem.setInstance(Objects.requireNonNull(create(request.getRequestURI())));
    return problem;
  }

  private static URI create(String str) {
    try {
      return new URI(str);
    } catch (URISyntaxException var2) {
      throw new IllegalArgumentException(var2.getMessage(), var2);
    }
  }
}
