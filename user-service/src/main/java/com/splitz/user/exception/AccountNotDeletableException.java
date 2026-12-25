package com.splitz.user.exception;

/** A debt or a group still depends on the account. */
public class AccountNotDeletableException extends RuntimeException {

  public AccountNotDeletableException(String message) {
    super(message);
  }
}
