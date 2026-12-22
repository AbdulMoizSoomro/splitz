package com.splitz.user.security;

import com.splitz.security.AuthCookie;
import com.splitz.security.JwtUtil;
import com.splitz.user.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Authentication", description = "Endpoints for logging in and out")
public class AuthController {
  private final UserService userService;
  private final AuthenticationManager authenticationManager;
  private final JwtUtil jwtUtil;
  private final AuthCookie authCookie;

  public AuthController(
      UserService userService,
      AuthenticationManager authenticationManager,
      JwtUtil jwtUtil,
      AuthCookie authCookie) {
    this.userService = userService;
    this.authenticationManager = authenticationManager;
    this.jwtUtil = jwtUtil;
    this.authCookie = authCookie;
  }

  @Operation(
      summary = "Authenticate user",
      description =
          "Authenticates a user with username and password. The JWT is set in the HttpOnly "
              + AuthCookie.NAME
              + " cookie and never returned in the body, so page scripts cannot read it.",
      responses = {
        @ApiResponse(
            responseCode = "204",
            description = "Authenticated; the JWT is in the Set-Cookie header",
            content = @Content),
        @ApiResponse(responseCode = "401", description = "Invalid credentials", content = @Content)
      })
  @PostMapping("/authenticate")
  public ResponseEntity<Void> authenticate(@RequestBody JwtRequest request) {
    // A failed login throws an AuthenticationException, which GlobalExceptionHandler maps to 401.
    authenticationManager.authenticate(
        new UsernamePasswordAuthenticationToken(request.username(), request.password()));

    final com.splitz.user.model.User user =
        (com.splitz.user.model.User) userService.loadUserByUsername(request.username());
    final String jwt = jwtUtil.generateToken(user);
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, authCookie.issue(jwt).toString())
        .build();
  }

  @Operation(
      summary = "Log out",
      description =
          "Clears the "
              + AuthCookie.NAME
              + " cookie. Script cannot delete an HttpOnly cookie, so the browser needs this"
              + " endpoint to end a session. Tokens are stateless: one copied before logout stays"
              + " valid until it expires.",
      responses = {
        @ApiResponse(
            responseCode = "204",
            description = "Logged out; the cookie is expired if the request carried it",
            content = @Content)
      })
  @PostMapping("/logout")
  public ResponseEntity<Void> logout(HttpServletRequest request) {
    // Only a request that carries the cookie may clear it. A cross-site form post never does
    // (SameSite=Strict), so answering it with a deletion would let any site log users out.
    if (AuthCookie.readFrom(request).isEmpty()) {
      return ResponseEntity.noContent().build();
    }
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, authCookie.expire().toString())
        .build();
  }

  public record JwtRequest(String username, String password) {}
}
