package com.splitz.user.config;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.client.RestClient;

@Configuration
public class RestClientConfig {

  /** Calls expense-service as the person whose request is being handled. */
  @Bean
  public RestClient expenseRestClient(
      RestClient.Builder builder,
      @Value("${services.expense-service.url}") String expenseServiceUrl,
      @Value("${services.expense-service.connect-timeout}") Duration connectTimeout,
      @Value("${services.expense-service.read-timeout}") Duration readTimeout) {
    // Its read timeout also covers a response that stalls partway through the body.
    SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
    requestFactory.setConnectTimeout(connectTimeout);
    requestFactory.setReadTimeout(readTimeout);

    return builder
        .baseUrl(expenseServiceUrl)
        .requestFactory(requestFactory)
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
