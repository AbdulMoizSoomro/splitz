package com.splitz.user.reproduction;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitz.security.AuthCookie;
import com.splitz.user.security.AuthController;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public class Issue13ReproTest {

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Test
  void loginAndGetMe_ShouldWork_WhenStandardizedOnId() throws Exception {
    // 1. Register a user
    String unique = UUID.randomUUID().toString().substring(0, 8);
    java.util.Map<String, Object> registration = new java.util.HashMap<>();
    registration.put("username", "user_" + unique);
    registration.put("email", "email_" + unique + "@example.com");
    registration.put("firstName", "First");
    registration.put("lastName", "Last");
    registration.put("password", "Password123!");

    mockMvc
        .perform(
            post("/users")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(registration)))
        .andExpect(status().isCreated());

    // 2. Authenticate
    AuthController.JwtRequest authRequest =
        new AuthController.JwtRequest("user_" + unique, "Password123!");
    MvcResult authResult =
        mockMvc
            .perform(
                post("/authenticate")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(authRequest)))
            .andExpect(status().isNoContent())
            .andReturn();

    // The JWT arrives in the HttpOnly auth cookie rather than the body
    Cookie authCookie = authResult.getResponse().getCookie(AuthCookie.NAME);

    // 3. Call /users/me with the cookie, as the browser does
    mockMvc
        .perform(get("/users/me").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.username").value("user_" + unique));
  }
}
