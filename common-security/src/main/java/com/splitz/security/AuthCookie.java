package com.splitz.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.Arrays;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * The cookie that carries the JWT between the browser and every service.
 *
 * <p>{@code HttpOnly} keeps the token out of reach of any script on the page, which is the reason
 * the cookie exists: a token in {@code localStorage} could be read by a single XSS flaw. {@code
 * SameSite=Strict} stops the browser attaching it to requests that another site starts. It has no
 * {@code Domain}, so it stays with the host that set it, and {@code Path=/} sends it to both
 * services when the frontend proxies them under one origin.
 *
 * <p>The issuer and {@link JwtRequestFilter} both go through this class, so the cookie's name and
 * attributes cannot drift apart. See ADR 0005.
 */
@Component
public class AuthCookie {

  public static final String NAME = "splitz_token";

  private final boolean secure;
  private final Duration maxAge;

  public AuthCookie(
      @Value("${app.security.auth-cookie.secure:true}") boolean secure,
      @Value("${jwt.expiration}") long expirationMillis) {
    this.secure = secure;
    this.maxAge = Duration.ofMillis(expirationMillis);
  }

  /** A cookie holding {@code jwt}, kept by the browser for exactly as long as the token lives. */
  public ResponseCookie issue(String jwt) {
    return withAttributes(jwt).maxAge(maxAge).build();
  }

  /**
   * A cookie that tells the browser to delete the auth cookie. It repeats the issued attributes,
   * because a browser may refuse to let a cookie without {@code Secure} replace one with it.
   */
  public ResponseCookie expire() {
    return withAttributes("").maxAge(Duration.ZERO).build();
  }

  /** The token the request presents in the auth cookie, if it sends a non-blank one. */
  public static Optional<String> readFrom(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return Optional.empty();
    }
    return Arrays.stream(cookies)
        .filter(cookie -> NAME.equals(cookie.getName()))
        .map(Cookie::getValue)
        .filter(StringUtils::hasText)
        .findFirst();
  }

  private ResponseCookie.ResponseCookieBuilder withAttributes(String value) {
    return ResponseCookie.from(NAME, value)
        .httpOnly(true)
        .secure(secure)
        .sameSite("Strict")
        .path("/");
  }
}
