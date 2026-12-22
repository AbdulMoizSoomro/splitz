package com.splitz.expense.exception;

public class PaymentRequestConflictException extends RuntimeException {
  public PaymentRequestConflictException() {
    super("This Payment request key was already used with different payment details");
  }
}
