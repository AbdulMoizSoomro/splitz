package com.splitz.expense.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.config.RestClientConfig;
import com.splitz.expense.dto.UserResponse;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.client.RestClient;

class RestClientUserClientTest {

  private MockWebServer mockBackEnd;
  private RestClientUserClient userClient;
  private final ObjectMapper objectMapper = new ObjectMapper();

  @BeforeEach
  void initialize() throws IOException {
    mockBackEnd = new MockWebServer();
    mockBackEnd.start();
    String baseUrl = String.format("http://localhost:%s", mockBackEnd.getPort());
    RestClient restClient = new RestClientConfig().userRestClient(RestClient.builder(), baseUrl);
    userClient = new RestClientUserClient(restClient);
  }

  @AfterEach
  void tearDown() throws IOException {
    SecurityContextHolder.clearContext();
    mockBackEnd.shutdown();
  }

  @Test
  void getUserById_WhenUserExists_ReturnsUser() throws Exception {
    UserResponse mockResponse =
        UserResponse.builder().id(1L).username("testuser").email("test@example.com").build();

    mockBackEnd.enqueue(
        new MockResponse()
            .setBody(objectMapper.writeValueAsString(mockResponse))
            .addHeader("Content-Type", "application/json"));

    Optional<UserResponse> result = userClient.getUserById(1L);

    assertThat(result).isPresent();
    assertThat(result.get().getUsername()).isEqualTo("testuser");
  }

  @Test
  void getUserById_WhenUserDoesNotExist_ReturnsEmpty() {
    mockBackEnd.enqueue(new MockResponse().setResponseCode(404));

    Optional<UserResponse> result = userClient.getUserById(1L);

    assertThat(result).isEmpty();
  }

  @Test
  void existsById_WhenUserExists_ReturnsTrue() throws Exception {
    UserResponse mockResponse = UserResponse.builder().id(1L).build();

    mockBackEnd.enqueue(
        new MockResponse()
            .setBody(objectMapper.writeValueAsString(mockResponse))
            .addHeader("Content-Type", "application/json"));

    boolean result = userClient.existsById(1L);

    assertThat(result).isTrue();
  }

  @Test
  void existsById_WhenUserDoesNotExist_ReturnsFalse() {
    mockBackEnd.enqueue(new MockResponse().setResponseCode(404));

    boolean result = userClient.existsById(1L);

    assertThat(result).isFalse();
  }

  @Test
  void getUsersByIds_WhenUsersExist_ReturnsUsers() throws Exception {
    UserResponse user1 = UserResponse.builder().id(1L).username("user1").build();
    UserResponse user2 = UserResponse.builder().id(2L).username("user2").build();
    List<UserResponse> mockResponse = Arrays.asList(user1, user2);

    mockBackEnd.enqueue(
        new MockResponse()
            .setBody(objectMapper.writeValueAsString(mockResponse))
            .addHeader("Content-Type", "application/json"));

    List<UserResponse> result = userClient.getUsersByIds(Arrays.asList(1L, 2L));

    assertThat(result).hasSize(2);
    assertThat(result.get(0).getUsername()).isEqualTo("user1");
    assertThat(result.get(1).getUsername()).isEqualTo("user2");
    assertThat(mockBackEnd.takeRequest().getRequestUrl().queryParameter("ids")).isEqualTo("1,2");
  }

  @Test
  void getFriends_ReturnsUsersFromFriendshipEndpoint() throws Exception {
    mockBackEnd.enqueue(
        new MockResponse()
            .setBody("[{\"id\":2,\"username\":\"friend\"}]")
            .addHeader("Content-Type", "application/json"));

    assertThat(userClient.getFriends(1L)).extracting(UserResponse::getId).containsExactly(2L);
    assertThat(mockBackEnd.takeRequest().getPath()).isEqualTo("/users/1/friends");
  }

  @Test
  void getUsersByIds_WhenIdsOmitted_SkipsHttpRequest() {
    assertThat(userClient.getUsersByIds(null)).isEmpty();
    assertThat(userClient.getUsersByIds(List.of())).isEmpty();
    assertThat(mockBackEnd.getRequestCount()).isZero();
  }

  @Test
  void getFriends_WhenResponseEmpty_ReturnsMutableEmptyList() {
    mockBackEnd.enqueue(new MockResponse());

    List<UserResponse> friends = userClient.getFriends(1L);

    assertThat(friends).isEmpty();
    friends.add(UserResponse.builder().id(2L).build());
    assertThat(friends).hasSize(1);
  }

  @Test
  void forwardsBearerTokenFromCurrentAuthentication() throws Exception {
    SecurityContextHolder.getContext()
        .setAuthentication(new UsernamePasswordAuthenticationToken("user", "access-token"));
    mockBackEnd.enqueue(
        new MockResponse().setBody("{\"id\":1}").addHeader("Content-Type", "application/json"));

    userClient.getUserById(1L);

    assertThat(mockBackEnd.takeRequest().getHeader("Authorization"))
        .isEqualTo("Bearer access-token");
  }

  @Test
  void omitsBearerTokenWithoutAuthentication() throws Exception {
    mockBackEnd.enqueue(
        new MockResponse().setBody("{\"id\":1}").addHeader("Content-Type", "application/json"));

    userClient.getUserById(1L);

    assertThat(mockBackEnd.takeRequest().getHeader("Authorization")).isNull();
  }

  @ParameterizedTest
  @ValueSource(ints = {401, 403, 500})
  void getUserById_PropagatesHttpErrors(int status) {
    mockBackEnd.enqueue(new MockResponse().setResponseCode(status));

    assertThatThrownBy(() -> userClient.getUserById(1L))
        .isInstanceOf(RuntimeException.class)
        .hasMessageContaining(Integer.toString(status));
  }
}
