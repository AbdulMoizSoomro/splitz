package com.splitz.user.exception;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

  @ExceptionHandler(UserAlreadyExistsException.class)
  public ProblemDetail handleUserAlreadyExists(
      UserAlreadyExistsException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.CONFLICT);
    problem.setTitle("User Already Exists");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/user-already-exists"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(ResourceNotFoundException.class)
  public ProblemDetail handleResourceNotFoundException(
      ResourceNotFoundException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
    problem.setTitle("Resource Not Found");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/resource-not-found"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(UsernameNotFoundException.class)
  public ProblemDetail handleUsernameNotFoundException(
      UsernameNotFoundException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
    problem.setTitle("User Not Found");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/user-not-found"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(FriendshipException.class)
  public ProblemDetail handleFriendshipException(
      FriendshipException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
    problem.setTitle("Friendship Error");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/friendship-error"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(AuthenticationException.class)
  public ProblemDetail handleAuthenticationException(
      AuthenticationException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.UNAUTHORIZED);
    problem.setTitle("Authentication Failed");
    problem.setDetail(ex.getMessage());
    problem.setType(URI.create("https://example.com/errors/authentication-failed"));
    problem.setInstance(URI.create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(AccessDeniedException.class)
  public ProblemDetail handleAccessDeniedException(
      AccessDeniedException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.FORBIDDEN);
    problem.setTitle("Access Denied");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/access-denied"));
    problem.setInstance(create(request.getRequestURI()));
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
    problem.setType(create("https://example.com/errors/validation-error"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(InvalidPaginationException.class)
  public ProblemDetail handleInvalidPagination(
      InvalidPaginationException ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
    problem.setTitle("Invalid Pagination Parameters");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/invalid-pagination"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @ExceptionHandler(Exception.class)
  public ProblemDetail handleGlobalException(Exception ex, HttpServletRequest request) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
    problem.setTitle("Internal Server Error");
    problem.setDetail(ex.getMessage());
    problem.setType(create("https://example.com/errors/internal-server-error"));
    problem.setInstance(create(request.getRequestURI()));
    return problem;
  }

  @org.springframework.lang.NonNull
  public static URI create(String str) {
    try {
      return new URI(str);
    } catch (URISyntaxException var2) {
      throw new IllegalArgumentException(var2.getMessage(), var2);
    }
  }
}
