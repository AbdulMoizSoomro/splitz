package com.splitz.user.client;

import com.splitz.user.exception.AccountNotDeletableException;
import com.splitz.user.exception.ExpenseServiceUnavailableException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
@RequiredArgsConstructor
public class ExpenseServiceClient {

  private final RestClient expenseRestClient;

  /**
   * Returns only if expense-service clearly says that the account can go. Every other outcome, such
   * as a timeout, an error status or an answer without a verdict, stops the deletion.
   */
  public void assertAccountDeletable(Long userId) {
    DeletionCheck check;
    try {
      check =
          expenseRestClient
              .get()
              .uri("/users/{id}/deletion-check", userId)
              .retrieve()
              .body(DeletionCheck.class);
    } catch (RestClientException ex) {
      throw new ExpenseServiceUnavailableException(ex);
    }
    if (check == null || check.deletable() == null) {
      throw new ExpenseServiceUnavailableException(
          new IllegalStateException("The deletion check came back without a verdict"));
    }
    if (!check.deletable()) {
      throw new AccountNotDeletableException(
          check.reasons() == null || check.reasons().isEmpty()
              ? "The account is still in use."
              : String.join(" ", check.reasons()));
    }
  }

  /** {@code deletable} is boxed so that an answer without it is not mistaken for a verdict. */
  private record DeletionCheck(Boolean deletable, List<String> reasons) {}
}
