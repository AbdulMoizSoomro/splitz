package com.splitz.user.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.splitz.security.JwtUtil;
import com.splitz.user.model.User;
import com.splitz.user.repository.OutboxRepository;
import com.splitz.user.repository.UserRepository;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** An account is deleted only after expense-service has said that nothing depends on it. */
@SpringBootTest(properties = "services.expense-service.read-timeout=300ms")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountDeletionIntegrationTest {

  private static final String CLEAN = "{\"deletable\":true,\"reasons\":[]}";

  private static HttpServer expenseService;
  private static ExecutorService expenseServiceThreads;
  private static volatile int answerStatus;
  private static volatile String answerBody;
  private static volatile long answerDelayMillis;
  private static final List<String> REQUESTS = new CopyOnWriteArrayList<>();

  @Autowired private MockMvc mockMvc;
  @Autowired private JwtUtil jwtUtil;
  @Autowired private UserRepository userRepository;
  @Autowired private OutboxRepository outboxRepository;

  private long userId;
  private String token;

  @DynamicPropertySource
  static void startExpenseService(DynamicPropertyRegistry registry) throws IOException {
    expenseService =
        HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    expenseServiceThreads = Executors.newCachedThreadPool();
    expenseService.setExecutor(expenseServiceThreads);
    expenseService.createContext(
        "/",
        exchange -> {
          REQUESTS.add(
              exchange.getRequestMethod()
                  + " "
                  + exchange.getRequestURI()
                  + " "
                  + exchange.getRequestHeaders().getFirst(HttpHeaders.AUTHORIZATION));
          try {
            Thread.sleep(answerDelayMillis);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
          byte[] body = answerBody.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set(HttpHeaders.CONTENT_TYPE, "application/json");
          exchange.sendResponseHeaders(answerStatus, body.length == 0 ? -1 : body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    expenseService.start();
    registry.add(
        "services.expense-service.url",
        () -> "http://127.0.0.1:" + expenseService.getAddress().getPort());
  }

  @AfterAll
  static void stopExpenseService() {
    expenseService.stop(0);
    expenseServiceThreads.shutdownNow();
  }

  @BeforeEach
  void setUp() {
    REQUESTS.clear();
    outboxRepository.deleteAll();
    answer(200, CLEAN);
    User user = new User("Anna", "account-deletion-anna", "irrelevant", new HashSet<>());
    user.setEmail("account-deletion-anna@example.com");
    userId = userRepository.save(user).getId();
    token = tokenFor(userId);
  }

  @AfterEach
  void tearDown() {
    userRepository.findById(userId).ifPresent(userRepository::delete);
    outboxRepository.deleteAll();
  }

  @Test
  void aCleanAccountIsDeletedAndAnnounced() throws Exception {
    deleteAccount().andExpect(status().isNoContent());

    assertThat(userRepository.existsById(userId)).isFalse();
    assertThat(outboxRepository.findAll())
        .extracting(event -> event.getEventType())
        .containsExactly("USER_DELETED");
    // Asked with the caller's own token, so expense-service can apply its own access rule.
    assertThat(REQUESTS)
        .containsExactly("GET /users/" + userId + "/deletion-check Bearer " + token);
  }

  @Test
  void openDebtsAndOwnedGroupsKeepTheAccountAndAreNamedInTheError() throws Exception {
    answer(
        200,
        "{\"deletable\":false,\"reasons\":[\"Settle your open balances first.\","
            + "\"Hand over or delete the groups you own first: Flat.\"]}");

    deleteAccount()
        .andExpect(status().isConflict())
        .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.title").value("Account Cannot Be Deleted"))
        .andExpect(
            jsonPath("$.detail")
                .value(
                    "Settle your open balances first."
                        + " Hand over or delete the groups you own first: Flat."));

    assertAccountKept();
  }

  /** Anything but a clear yes counts as no answer, including a yes that is missing. */
  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "500 | {}",
        "404 | {}",
        "403 | {}",
        "200 | {}",
        "200 | ''",
        "200 | null",
        "200 | not json",
        "302 | ''"
      })
  void anUnusableAnswerKeepsTheAccount(int status, String body) throws Exception {
    answer(status, body);

    expectUnavailable();
  }

  @Test
  void aSilentExpenseServiceKeepsTheAccount() {
    answerDelayMillis = 1500;

    assertTimeoutPreemptively(Duration.ofSeconds(10), this::expectUnavailable);
  }

  @Test
  void anUnknownUserIsNotFoundWithoutAskingExpenseService() throws Exception {
    long unknown = userId + 1_000_000;
    mockMvc
        .perform(
            delete("/users/" + unknown)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenFor(unknown)))
        .andExpect(status().isNotFound());

    assertThat(REQUESTS).isEmpty();
  }

  private void expectUnavailable() throws Exception {
    deleteAccount()
        .andExpect(status().isServiceUnavailable())
        .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.title").value("Expense Service Unavailable"))
        .andExpect(content().string(not(containsString("127.0.0.1"))));

    assertAccountKept();
  }

  private void assertAccountKept() {
    assertThat(userRepository.existsById(userId)).isTrue();
    assertThat(outboxRepository.findAll()).isEmpty();
  }

  private ResultActions deleteAccount() throws Exception {
    return mockMvc.perform(
        delete("/users/" + userId).header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
  }

  private String tokenFor(long id) {
    return jwtUtil.generateToken(String.valueOf(id), id, List.of("ROLE_USER"));
  }

  private static void answer(int status, String body) {
    answerStatus = status;
    answerBody = body;
    answerDelayMillis = 0;
  }
}
