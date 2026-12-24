package com.splitz.expense.exception;

/** user-service could not be reached, or did not answer in time. */
public class UserServiceUnavailableException extends RuntimeException {

  public UserServiceUnavailableException(Throwable cause) {
    super("The user service is not responding. Please try again shortly.", cause);
  }
}
