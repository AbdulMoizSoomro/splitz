package com.splitz.user.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.security.AuthCookie;
import com.splitz.security.JwtUtil;
import com.splitz.user.dto.UserDTO;
import com.splitz.user.model.User;
import com.splitz.user.service.UserService;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockCookie;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Login, logout and the CSRF rule for the HttpOnly auth cookie (issue #78, ADR 0005), through the
 * real security filter chain.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CookieAuthenticationIntegrationTest {

  private static final String PASSWORD = "P@ssw0rd123";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private UserService userService;
  @Autowired private JwtUtil jwtUtil;

  private User user;
  // User.getUsername() is the user's id (ADR 0001), so keep the login name separately.
  private String username;

  @BeforeEach
  void createUser() {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    UserDTO dto = new UserDTO();
    dto.setUsername("cookie_" + suffix);
    dto.setEmail("cookie_" + suffix + "@example.com");
    dto.setFirstName("Cookie");
    dto.setLastName("Monster");
    dto.setPassword(PASSWORD);
    userService.createUser(dto);
    username = dto.getUsername();
    user = userService.findByusername(username).orElseThrow();
  }

  private MockHttpServletRequestBuilder loginRequest(String password) throws Exception {
    return post("/authenticate")
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            objectMapper.writeValueAsString(Map.of("username", username, "password", password)));
  }

  private Cookie login() throws Exception {
    Cookie cookie =
        mockMvc
            .perform(loginRequest(PASSWORD))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse()
            .getCookie(AuthCookie.NAME);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private MockHttpServletRequestBuilder renameTo(String firstName) throws Exception {
    return put("/users/" + user.getId())
        .contentType(MediaType.APPLICATION_JSON)
        .content(objectMapper.writeValueAsString(Map.of("firstName", firstName)));
  }

  private String currentFirstName() {
    return userService.findByusername(username).orElseThrow().getFirstName();
  }

  @Test
  void loginSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken() throws Exception {
    var response =
        mockMvc
            .perform(loginRequest(PASSWORD))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""))
            .andReturn()
            .getResponse();

    MockCookie cookie = (MockCookie) response.getCookie(AuthCookie.NAME);
    assertThat(cookie).isNotNull();
    assertThat(cookie.isHttpOnly()).isTrue();
    assertThat(cookie.getSecure()).isTrue();
    assertThat(cookie.getSameSite()).isEqualTo("Strict");
    assertThat(cookie.getPath()).isEqualTo("/");
    assertThat(cookie.getDomain()).isNull();
    assertThat(cookie.getMaxAge()).isEqualTo(86_400);
    assertThat(jwtUtil.extractUserId(cookie.getValue())).isEqualTo(user.getId());
  }

  @Test
  void loginWithAWrongPasswordReturns401AndSetsNoCookie() throws Exception {
    mockMvc
        .perform(loginRequest("wrong-password"))
        .andExpect(status().isUnauthorized())
        .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
  }

  @Test
  void theCookieAuthenticatesRequests() throws Exception {
    mockMvc
        .perform(get("/users/me").cookie(login()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.username").value(username));
  }

  @Test
  void aBearerTokenStillAuthenticatesRequests() throws Exception {
    String token = login().getValue();

    mockMvc
        .perform(get("/users/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.username").value(username));
  }

  @Test
  void aStateChangingCookieRequestWithoutTheAjaxHeaderIsRejected() throws Exception {
    mockMvc.perform(renameTo("Forged").cookie(login())).andExpect(status().isForbidden());

    assertThat(currentFirstName()).isEqualTo("Cookie");
  }

  @Test
  void aStateChangingCookieRequestWithTheAjaxHeaderSucceeds() throws Exception {
    mockMvc
        .perform(renameTo("Renamed").cookie(login()).header("X-Requested-With", "XMLHttpRequest"))
        .andExpect(status().isOk());

    assertThat(currentFirstName()).isEqualTo("Renamed");
  }

  @Test
  void aStateChangingBearerRequestNeedsNoAjaxHeader() throws Exception {
    String token = login().getValue();

    mockMvc
        .perform(renameTo("ViaBearer").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isOk());

    assertThat(currentFirstName()).isEqualTo("ViaBearer");
  }

  @Test
  void logoutExpiresTheCookieWithTheSameAttributes() throws Exception {
    var response =
        mockMvc
            .perform(post("/logout").cookie(login()).header("X-Requested-With", "XMLHttpRequest"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse();

    MockCookie cookie = (MockCookie) response.getCookie(AuthCookie.NAME);
    assertThat(cookie).isNotNull();
    assertThat(cookie.getValue()).isEmpty();
    assertThat(cookie.getMaxAge()).isZero();
    assertThat(cookie.isHttpOnly()).isTrue();
    assertThat(cookie.getSecure()).isTrue();
    assertThat(cookie.getSameSite()).isEqualTo("Strict");
    assertThat(cookie.getPath()).isEqualTo("/");
  }

  @Test
  void logoutStillClearsACookieWhoseTokenIsNoLongerValid() throws Exception {
    // An expired or tampered token must not trap the user in a session they cannot end.
    var response =
        mockMvc
            .perform(
                post("/logout")
                    .cookie(new Cookie(AuthCookie.NAME, "expired-or-tampered"))
                    .header("X-Requested-With", "XMLHttpRequest"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse();

    assertThat(response.getCookie(AuthCookie.NAME).getMaxAge()).isZero();
  }

  @Test
  void logoutWithoutTheCookieLeavesTheBrowserCookiesAlone() throws Exception {
    // A cross-site form posting here never carries the SameSite=Strict cookie, so answering it
    // with a deletion would let any site log users out.
    mockMvc
        .perform(post("/logout"))
        .andExpect(status().isNoContent())
        .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
  }

  @Test
  void logoutWithTheCookieButWithoutTheAjaxHeaderIsRejected() throws Exception {
    mockMvc
        .perform(post("/logout").cookie(login()))
        .andExpect(status().isForbidden())
        .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
  }
}
