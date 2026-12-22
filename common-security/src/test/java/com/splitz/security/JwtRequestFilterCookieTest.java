package com.splitz.security;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * The filter against real tokens: reading the JWT from the cookie or the bearer header, and the
 * CSRF rule that applies only when the cookie is the credential (ADR 0005).
 */
class JwtRequestFilterCookieTest {

  private static final String SECRET =
      "404E635266556A586E3272357538782F413F4428472B4B6250645367566B5970";

  private JwtUtil jwtUtil;
  private JwtRequestFilter filter;
  private String token;
  private MockHttpServletResponse response;
  private MockFilterChain chain;

  @BeforeEach
  void setUp() {
    SecurityContextHolder.clearContext();
    jwtUtil = new JwtUtil();
    ReflectionTestUtils.setField(jwtUtil, "secret", SECRET);
    ReflectionTestUtils.setField(jwtUtil, "expiration", 3_600_000L);
    jwtUtil.init();
    // Every token here carries userId and roles claims, so the filter never needs to look a user
    // up. Failing loudly makes an unexpected lookup visible.
    filter =
        new JwtRequestFilter(
            username -> {
              throw new UsernameNotFoundException(username);
            },
            jwtUtil);
    token = jwtUtil.generateToken("42", 42L, List.of("ROLE_USER"));
    response = new MockHttpServletResponse();
    chain = new MockFilterChain();
  }

  @AfterEach
  void tearDown() {
    SecurityContextHolder.clearContext();
  }

  private static MockHttpServletRequest request(String method) {
    return new MockHttpServletRequest(method, "/anything");
  }

  private static MockHttpServletRequest withCookie(MockHttpServletRequest request, String jwt) {
    request.setCookies(new Cookie(AuthCookie.NAME, jwt));
    return request;
  }

  private static MockHttpServletRequest withAjaxHeader(MockHttpServletRequest request) {
    request.addHeader("X-Requested-With", "XMLHttpRequest");
    return request;
  }

  private static Authentication authentication() {
    return SecurityContextHolder.getContext().getAuthentication();
  }

  private boolean chainContinued() {
    return chain.getRequest() != null;
  }

  @Test
  void authenticatesFromTheCookieWhenNoBearerHeaderIsSent() throws Exception {
    filter.doFilter(withCookie(request("GET"), token), response, chain);

    assertThat(authentication()).isNotNull();
    assertThat(authentication().getName()).isEqualTo("42");
    assertThat(chainContinued()).isTrue();
  }

  @Test
  void keepsTheRawCookieTokenAsCredentialsSoServiceCallsCanForwardIt() throws Exception {
    // expense-service forwards getCredentials() to user-service as a bearer token.
    filter.doFilter(withCookie(request("GET"), token), response, chain);

    assertThat(authentication().getCredentials()).isEqualTo(token);
  }

  @Test
  void stillAuthenticatesFromABearerHeaderAlone() throws Exception {
    MockHttpServletRequest request = request("GET");
    request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token);

    filter.doFilter(request, response, chain);

    assertThat(authentication().getName()).isEqualTo("42");
    assertThat(authentication().getCredentials()).isEqualTo(token);
  }

  @Test
  void prefersTheBearerHeaderWhenBothAreSent() throws Exception {
    String headerToken = jwtUtil.generateToken("7", 7L, List.of("ROLE_USER"));
    MockHttpServletRequest request = withCookie(request("GET"), token);
    request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + headerToken);

    filter.doFilter(request, response, chain);

    assertThat(authentication().getName()).isEqualTo("7");
    assertThat(authentication().getCredentials()).isEqualTo(headerToken);
  }

  @Test
  void leavesTheRequestAnonymousWhenTheCookieHoldsAnInvalidToken() throws Exception {
    filter.doFilter(withCookie(request("GET"), "not-a-jwt"), response, chain);

    assertThat(authentication()).isNull();
    assertThat(chainContinued()).isTrue();
  }

  @ParameterizedTest
  @ValueSource(strings = {"POST", "PUT", "PATCH", "DELETE"})
  void rejectsAStateChangingCookieRequestWithoutTheAjaxHeader(String method) throws Exception {
    filter.doFilter(withCookie(request(method), token), response, chain);

    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(response.getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
    assertThat(response.getContentAsString()).contains("X-Requested-With");
    assertThat(authentication()).isNull();
    assertThat(chainContinued()).isFalse();
  }

  @Test
  void rejectsTheCookieEvenWhenItsTokenIsInvalid() throws Exception {
    // The rule is about where the request came from, not whether the token is any good.
    filter.doFilter(withCookie(request("POST"), "not-a-jwt"), response, chain);

    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(chainContinued()).isFalse();
  }

  @Test
  void acceptsAStateChangingCookieRequestThatSendsTheAjaxHeader() throws Exception {
    filter.doFilter(withAjaxHeader(withCookie(request("POST"), token)), response, chain);

    assertThat(authentication().getName()).isEqualTo("42");
    assertThat(chainContinued()).isTrue();
  }

  @Test
  void requiresTheExactAjaxHeaderValue() throws Exception {
    // Android WebViews have sent X-Requested-With: <app package> on every request, forms included.
    MockHttpServletRequest request = withCookie(request("POST"), token);
    request.addHeader("X-Requested-With", "com.example.app");

    filter.doFilter(request, response, chain);

    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(chainContinued()).isFalse();
  }

  @ParameterizedTest
  @ValueSource(strings = {"GET", "HEAD", "OPTIONS"})
  void doesNotRequireTheAjaxHeaderForSafeMethods(String method) throws Exception {
    filter.doFilter(withCookie(request(method), token), response, chain);

    assertThat(authentication().getName()).isEqualTo("42");
    assertThat(chainContinued()).isTrue();
  }

  @Test
  void doesNotRequireTheAjaxHeaderWhenTheTokenComesFromTheBearerHeader() throws Exception {
    // A browser never attaches a bearer header on its own, so it cannot be forged cross-site.
    MockHttpServletRequest request = request("POST");
    request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token);

    filter.doFilter(request, response, chain);

    assertThat(authentication().getName()).isEqualTo("42");
    assertThat(chainContinued()).isTrue();
  }

  @Test
  void treatsANonBearerAuthorizationHeaderAsNoExemption() throws Exception {
    // Browsers can replay cached Basic credentials by themselves; only Bearer is deliberate.
    MockHttpServletRequest request = withCookie(request("POST"), token);
    request.addHeader(HttpHeaders.AUTHORIZATION, "Basic dXNlcjpwYXNz");

    filter.doFilter(request, response, chain);

    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(chainContinued()).isFalse();
  }

  @Test
  void letsAStateChangingRequestWithoutAnyCredentialThroughUnauthenticated() throws Exception {
    // Login and registration carry no credential; authorization decides what happens next.
    filter.doFilter(request("POST"), response, chain);

    assertThat(authentication()).isNull();
    assertThat(chainContinued()).isTrue();
  }
}
