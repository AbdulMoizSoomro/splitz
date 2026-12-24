package com.splitz.expense.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/** An invite link that did exist but no longer lets anyone in. */
@ResponseStatus(HttpStatus.GONE)
public class InactiveInviteException extends RuntimeException {

  public InactiveInviteException(String message) {
    super(message);
  }
}
