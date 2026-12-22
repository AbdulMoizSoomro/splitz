package com.splitz.expense.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.client.RestClient;

@Configuration
public class RestClientConfig {

  @Bean
  public RestClient userRestClient(
      RestClient.Builder builder, @Value("${services.user-service.url}") String userServiceUrl) {
    return builder
        .baseUrl(userServiceUrl)
        .requestInterceptor(
            (request, body, execution) -> {
              Authentication authentication =
                  SecurityContextHolder.getContext().getAuthentication();
              if (authentication != null
                  && authentication.getCredentials() instanceof String token) {
                request.getHeaders().setBearerAuth(token);
              }
              return execution.execute(request, body);
            })
        .build();
  }
}
