package com.splitz.expense.config;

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

  @Bean
  public RestClient userRestClient(
      RestClient.Builder builder,
      @Value("${services.user-service.url}") String userServiceUrl,
      @Value("${services.user-service.connect-timeout}") Duration connectTimeout,
      @Value("${services.user-service.read-timeout}") Duration readTimeout) {
    // Chosen explicitly because its read timeout also covers a response that stalls partway through
    // the body. The JDK HttpClient factory stops counting once the headers arrive.
    SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
    requestFactory.setConnectTimeout(connectTimeout);
    requestFactory.setReadTimeout(readTimeout);

    return builder
        .baseUrl(userServiceUrl)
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
