package com.splitz.expense.client;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.splitz.expense.dto.UserResponse;
import com.splitz.expense.exception.UserServiceUnavailableException;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
@Slf4j
public class RestClientUserClient implements UserClient {

  private final RestClient userRestClient;

  public RestClientUserClient(RestClient userRestClient) {
    this.userRestClient = userRestClient;
  }

  @Override
  public Optional<UserResponse> getUserById(Long id) {
    log.info("Fetching user with id: {}", id);
    return Optional.ofNullable(
        translateIoFailure(
            () ->
                userRestClient
                    .get()
                    .uri("/users/{id}", id)
                    .retrieve()
                    .onStatus(
                        status -> status.equals(HttpStatus.NOT_FOUND), (request, response) -> {})
                    .body(UserResponse.class)));
  }

  @Override
  public List<UserResponse> getUsersByIds(List<Long> ids) {
    if (ids == null || ids.isEmpty()) {
      return Collections.emptyList();
    }
    log.info("Fetching users with ids: {}", ids);
    String idsParam = ids.stream().map(String::valueOf).collect(Collectors.joining(","));
    return readUsers(
        userRestClient
            .get()
            .uri(uriBuilder -> uriBuilder.path("/users/bulk").queryParam("ids", idsParam).build()));
  }

  @Override
  public List<UserResponse> getFriends(Long userId) {
    log.info("Fetching friends for user with id: {}", userId);
    return readUsers(userRestClient.get().uri("/users/{id}/friends", userId));
  }

  @Override
  public boolean existsById(Long id) {
    log.info("Checking existence of user with id: {}", id);
    return getUserById(id).isPresent();
  }

  private List<UserResponse> readUsers(RestClient.RequestHeadersSpec<?> request) {
    List<UserResponse> users =
        translateIoFailure(
            () -> request.retrieve().body(new ParameterizedTypeReference<List<UserResponse>>() {}));
    return users != null ? users : new ArrayList<>();
  }

  /**
   * Reports a timeout or lost connection as {@link UserServiceUnavailableException}. Spring and
   * Jackson wrap it differently depending on how far the response got, so the root cause decides.
   * Malformed JSON is also an {@code IOException}, but there user-service did answer. It passes
   * through unchanged, as do error statuses.
   */
  private static <T> T translateIoFailure(Supplier<T> call) {
    try {
      return call.get();
    } catch (RestClientException ex) {
      Throwable rootCause = ex.getMostSpecificCause();
      if (rootCause instanceof IOException && !(rootCause instanceof JsonProcessingException)) {
        throw new UserServiceUnavailableException(ex);
      }
      throw ex;
    }
  }
}
