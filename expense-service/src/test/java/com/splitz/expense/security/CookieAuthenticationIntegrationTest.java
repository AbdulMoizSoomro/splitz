package com.splitz.expense.security;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.expense.client.UserClient;
import com.splitz.expense.dto.CreateGroupRequest;
import com.splitz.security.AuthCookie;
import com.splitz.security.JwtUtil;
import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/**
 * expense-service honours the auth cookie set by user-service, and applies the same CSRF rule to it
 * (ADR 0005). Each test rolls back, so the groups it creates never reach other test classes.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CookieAuthenticationIntegrationTest {

  private static final long USER_ID = 9_100_001L;

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JwtUtil jwtUtil;

  @MockBean private UserClient userClient;

  private String token;

  @BeforeEach
  void setUp() {
    when(userClient.existsById(anyLong())).thenReturn(true);
    token = jwtUtil.generateToken(String.valueOf(USER_ID), USER_ID, List.of("ROLE_USER"));
  }

  private Cookie authCookie() {
    return new Cookie(AuthCookie.NAME, token);
  }

  private MockHttpServletRequestBuilder createGroup() throws Exception {
    CreateGroupRequest request = new CreateGroupRequest();
    request.setName("Cookie Jar");
    return post("/groups")
        .contentType(MediaType.APPLICATION_JSON)
        .content(objectMapper.writeValueAsString(request));
  }

  @Test
  void theCookieAuthenticatesReads() throws Exception {
    mockMvc.perform(get("/groups").cookie(authCookie())).andExpect(status().isOk());
  }

  @Test
  void requestsWithoutAnyCredentialAreStillUnauthorized() throws Exception {
    mockMvc.perform(get("/groups")).andExpect(status().isUnauthorized());
  }

  @Test
  void aStateChangingCookieRequestWithoutTheAjaxHeaderIsRejected() throws Exception {
    mockMvc.perform(createGroup().cookie(authCookie())).andExpect(status().isForbidden());

    mockMvc
        .perform(get("/groups").cookie(authCookie()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").isEmpty());
  }

  @Test
  void aStateChangingCookieRequestWithTheAjaxHeaderSucceeds() throws Exception {
    mockMvc
        .perform(createGroup().cookie(authCookie()).header("X-Requested-With", "XMLHttpRequest"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.name").value("Cookie Jar"));
  }

  @Test
  void aStateChangingBearerRequestNeedsNoAjaxHeader() throws Exception {
    mockMvc
        .perform(createGroup().header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isCreated());
  }
}
