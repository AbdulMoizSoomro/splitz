package com.splitz.security;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * Authenticates a request from the JWT it presents.
 *
 * <p>The token comes from an {@code Authorization: Bearer} header when one is sent, and otherwise
 * from the {@link AuthCookie}. The header wins because it is a deliberate, per-request credential.
 * The raw token always ends up as the authentication's credentials, which expense-service forwards
 * to user-service on service-to-service calls.
 *
 * <p>The cookie needs a CSRF rule that the header does not. A browser attaches the cookie to every
 * request on its own, so a state-changing request authenticated by it must also carry {@code
 * X-Requested-With: XMLHttpRequest}. A cross-site form cannot set that header, and a cross-origin
 * script can only set it after a CORS preflight that the services reject. Enforcing the rule here,
 * where the cookie is honoured, means no service can accept the cookie without it. See ADR 0005.
 */
@Component
public class JwtRequestFilter implements Filter {

  private static final String AJAX_HEADER = "X-Requested-With";
  private static final String AJAX_HEADER_VALUE = "XMLHttpRequest";

  private static final String BEARER_PREFIX = "Bearer ";
  private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");
  private static final String CROSS_SITE_PROBLEM =
      "{\"title\":\"Forbidden\",\"status\":403,\"detail\":\"A request that changes state using the"
          + " session cookie must send X-Requested-With: XMLHttpRequest.\"}";

  private final UserDetailsService userDetailsService;
  private final JwtUtil jwtUtil;

  public JwtRequestFilter(UserDetailsService userDetailsService, JwtUtil jwtUtil) {
    this.userDetailsService = userDetailsService;
    this.jwtUtil = jwtUtil;
  }

  @Override
  public void doFilter(
      ServletRequest servletRequest, ServletResponse servletResponse, FilterChain filterChain)
      throws IOException, ServletException {
    HttpServletRequest request = (HttpServletRequest) servletRequest;
    HttpServletResponse response = (HttpServletResponse) servletResponse;

    Optional<PresentedToken> presented = presentedToken(request);
    if (presented.isEmpty()) {
      filterChain.doFilter(request, response);
      return;
    }
    if (presented.get().fromCookie() && !isSafeFromCsrf(request)) {
      rejectCrossSiteRequest(response);
      return;
    }

    final String jwt = presented.get().value();
    String username;
    try {
      username = jwtUtil.extractUsername(jwt);
    } catch (Exception e) {
      // Invalid JWT token - just continue without authentication
      filterChain.doFilter(request, response);
      return;
    }

    if (username != null && SecurityContextHolder.getContext().getAuthentication() == null) {
      try {
        Long userId = jwtUtil.extractUserId(jwt);
        java.util.List<String> roles = jwtUtil.extractRoles(jwt);

        if (userId != null && roles != null) {
          // Stateless authentication using claims from the JWT
          java.util.List<org.springframework.security.core.authority.SimpleGrantedAuthority>
              authorities =
                  roles.stream()
                      .map(org.springframework.security.core.authority.SimpleGrantedAuthority::new)
                      .collect(java.util.stream.Collectors.toList());

          UserDetails userDetails =
              new org.springframework.security.core.userdetails.User(
                  String.valueOf(userId), "", authorities);

          if (jwtUtil.isTokenValid(jwt, userDetails)) {
            UsernamePasswordAuthenticationToken authToken =
                new UsernamePasswordAuthenticationToken(userDetails, jwt, authorities);
            authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
            SecurityContextHolder.getContext().setAuthentication(authToken);
          }
        } else {
          // Fallback to UserDetailsService for backward compatibility (tokens without userId/roles
          // claims)
          UserDetails userDetails = this.userDetailsService.loadUserByUsername(username);
          if (jwtUtil.isTokenValid(jwt, userDetails)) {
            UsernamePasswordAuthenticationToken authToken =
                new UsernamePasswordAuthenticationToken(
                    userDetails, jwt, userDetails.getAuthorities());
            authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
            SecurityContextHolder.getContext().setAuthentication(authToken);
          }
        }
      } catch (Exception e) {
        // Failed to validate token - just continue without authentication
      }
    }
    filterChain.doFilter(request, response);
  }

  private static Optional<PresentedToken> presentedToken(HttpServletRequest request) {
    String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);
    if (StringUtils.hasText(authHeader) && authHeader.startsWith(BEARER_PREFIX)) {
      return Optional.of(new PresentedToken(authHeader.substring(BEARER_PREFIX.length()), false));
    }
    return AuthCookie.readFrom(request).map(token -> new PresentedToken(token, true));
  }

  private static boolean isSafeFromCsrf(HttpServletRequest request) {
    return SAFE_METHODS.contains(request.getMethod())
        || AJAX_HEADER_VALUE.equals(request.getHeader(AJAX_HEADER));
  }

  private static void rejectCrossSiteRequest(HttpServletResponse response) throws IOException {
    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
    response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
    response.getWriter().write(CROSS_SITE_PROBLEM);
  }

  /** A JWT the request presents, and whether the browser attached it rather than the caller. */
  private record PresentedToken(String value, boolean fromCookie) {}
}
