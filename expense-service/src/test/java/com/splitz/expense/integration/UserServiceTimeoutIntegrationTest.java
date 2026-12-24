package com.splitz.expense.integration;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.splitz.security.JwtUtil;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** A user-service that accepts connections but never answers must not hang a request. */
@SpringBootTest(properties = "services.user-service.read-timeout=300ms")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class UserServiceTimeoutIntegrationTest {

  private static final long USER_ID = 9_200_001L;

  /** The operating system completes the connection; nothing ever reads the request or replies. */
  private static ServerSocket silentServer;

  @Autowired private MockMvc mockMvc;
  @Autowired private JwtUtil jwtUtil;

  @DynamicPropertySource
  static void pointAtSilentServer(DynamicPropertyRegistry registry) throws IOException {
    silentServer = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
    registry.add(
        "services.user-service.url", () -> "http://127.0.0.1:" + silentServer.getLocalPort());
  }

  @AfterAll
  static void closeSilentServer() throws IOException {
    silentServer.close();
  }

  @Test
  void aRequestThatNeedsASilentUserServiceGetsA503Problem() {
    String token = jwtUtil.generateToken(String.valueOf(USER_ID), USER_ID, List.of("ROLE_USER"));

    assertTimeoutPreemptively(
        Duration.ofSeconds(10),
        () ->
            mockMvc
                .perform(
                    get("/groups/1/potential-members")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.title").value("User Service Unavailable"))
                .andExpect(jsonPath("$.instance").value("/groups/1/potential-members"))
                .andExpect(content().string(not(containsString("127.0.0.1")))));
  }
}
