package com.splitz.expense.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Makes two requests overlap in a fixed order, instead of hoping that they happen to. */
class OverlappingRequests {

  private final MockMvc mockMvc;
  private final TransactionTemplate transaction;

  OverlappingRequests(MockMvc mockMvc, PlatformTransactionManager transactionManager) {
    this.mockMvc = mockMvc;
    this.transaction = new TransactionTemplate(transactionManager);
  }

  /**
   * Handles {@code first} without committing it, sends {@code second} from another thread, checks
   * that it waits, and then commits the first one.
   *
   * @return the status of the second request
   */
  int statusOfSecond(MockHttpServletRequestBuilder first, MockHttpServletRequestBuilder second)
      throws Exception {
    return statusWhenSentDuring(
        () -> assertThat(status(first)).as("status of the first request").isBetween(200, 299),
        second);
  }

  /** Like {@link #statusOfSecond}, for anything that runs in the first transaction. */
  int statusWhenSentDuring(Runnable first, MockHttpServletRequestBuilder second) throws Exception {
    return statusWhenSentDuring(first, second, () -> {});
  }

  /** Also runs {@code whileWaiting} in the first transaction once the second request waits. */
  int statusWhenSentDuring(
      Runnable first, MockHttpServletRequestBuilder second, Runnable whileWaiting)
      throws Exception {
    ExecutorService otherUser = Executors.newSingleThreadExecutor();
    try {
      Future<Integer> response =
          transaction.execute(
              status -> {
                first.run();
                Future<Integer> waiting = otherUser.submit(() -> status(second));
                assertThatThrownBy(() -> waiting.get(500, TimeUnit.MILLISECONDS))
                    .as("the second request has to wait for the first")
                    .isInstanceOf(TimeoutException.class);
                whileWaiting.run();
                return waiting;
              });
      return response.get(10, TimeUnit.SECONDS);
    } finally {
      otherUser.shutdownNow();
    }
  }

  private int status(MockHttpServletRequestBuilder request) {
    try {
      return mockMvc.perform(request).andReturn().getResponse().getStatus();
    } catch (Exception ex) {
      throw new IllegalStateException(ex);
    }
  }
}
