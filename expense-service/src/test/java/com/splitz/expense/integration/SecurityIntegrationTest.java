package com.splitz.expense.integration;

import static org.hamcrest.Matchers.containsStringIgnoringCase;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public class SecurityIntegrationTest {

  @Autowired private MockMvc mockMvc;

  @Test
  void whenAccessingProtectedEndpointWithoutToken_thenUnauthorized() throws Exception {
    mockMvc.perform(get("/categories")).andExpect(status().isUnauthorized());
  }

  @Test
  void whenAccessingPublicEndpoint_thenOk() throws Exception {
    mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
  }

  /**
   * The request names the service's own port, because a page on the same origin skips CORS. A
   * preflight answers 200 even when it leaves a header out, so the list is what matters.
   */
  @Test
  void whenAnotherOriginSendsAPaymentRequestKey_thenCorsAllowsTheHeader() throws Exception {
    mockMvc
        .perform(
            options("http://localhost:8081/payments")
                .header(HttpHeaders.ORIGIN, "http://localhost")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .header(
                    HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "Content-Type, Idempotency-Key"))
        .andExpect(status().isOk())
        .andExpect(
            header()
                .string(
                    HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS,
                    containsStringIgnoringCase("Idempotency-Key")));
  }
}
