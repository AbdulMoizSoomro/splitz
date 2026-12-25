package com.splitz.user.exception;

/** expense-service could not be reached, or gave no usable answer. */
public class ExpenseServiceUnavailableException extends RuntimeException {

  public ExpenseServiceUnavailableException(Throwable cause) {
    super("The expense service is not responding. Please try again shortly.", cause);
  }
}
