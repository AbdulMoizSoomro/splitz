package com.splitz.security;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseCookie;
import org.springframework.mock.web.MockHttpServletRequest;

class AuthCookieTest {

  private static final long ONE_DAY_MS = 86_400_000L;

  private final AuthCookie authCookie = new AuthCookie(true, ONE_DAY_MS);

  @Test
  void issuedCookieIsHttpOnlySecureStrictAndLivesAsLongAsTheToken() {
    ResponseCookie cookie = authCookie.issue("jwt-value");

    assertThat(cookie.getName()).isEqualTo("splitz_token");
    assertThat(cookie.getValue()).isEqualTo("jwt-value");
    assertThat(cookie.isHttpOnly()).isTrue();
    assertThat(cookie.isSecure()).isTrue();
    assertThat(cookie.getSameSite()).isEqualTo("Strict");
    assertThat(cookie.getPath()).isEqualTo("/");
    assertThat(cookie.getDomain()).isNull();
    assertThat(cookie.getMaxAge()).hasSeconds(86_400);
  }

  @Test
  void expiredCookieKeepsTheIssuedAttributesSoTheBrowserReplacesIt() {
    ResponseCookie cookie = authCookie.expire();

    assertThat(cookie.getName()).isEqualTo("splitz_token");
    assertThat(cookie.getValue()).isEmpty();
    assertThat(cookie.getMaxAge()).isZero();
    assertThat(cookie.isHttpOnly()).isTrue();
    assertThat(cookie.isSecure()).isTrue();
    assertThat(cookie.getSameSite()).isEqualTo("Strict");
    assertThat(cookie.getPath()).isEqualTo("/");
  }

  @Test
  void secureFlagCanBeRelaxedForBrowsersThatRejectItOverPlainHttp() {
    AuthCookie plainHttp = new AuthCookie(false, ONE_DAY_MS);

    assertThat(plainHttp.issue("jwt-value").isSecure()).isFalse();
    assertThat(plainHttp.expire().isSecure()).isFalse();
  }

  @Test
  void readsTheTokenFromTheRequest() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setCookies(new Cookie("theme", "dark"), new Cookie("splitz_token", "jwt-value"));

    assertThat(AuthCookie.readFrom(request)).contains("jwt-value");
  }

  @Test
  void treatsAMissingOrBlankCookieAsNoToken() {
    MockHttpServletRequest withoutCookies = new MockHttpServletRequest();
    MockHttpServletRequest withBlankCookie = new MockHttpServletRequest();
    withBlankCookie.setCookies(new Cookie("splitz_token", ""));

    assertThat(AuthCookie.readFrom(withoutCookies)).isEmpty();
    assertThat(AuthCookie.readFrom(withBlankCookie)).isEmpty();
  }
}
