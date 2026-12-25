package com.splitz.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class JwtSecretGuardTest {

  private static final String PRIVATE_SECRET =
      Base64.getEncoder().encodeToString("only-for-this-test-0123456789-0123456789".getBytes());

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withUserConfiguration(JwtSecretGuard.class, JwtUtil.class)
          .withPropertyValues("jwt.expiration=60000");

  @Test
  void refusesToStartWithoutASecret() {
    runner
        .withPropertyValues("spring.profiles.active=prod")
        .run(context -> assertThat(context).getFailure().hasMessageContaining("missing"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"prod", "dev"})
  void refusesToStartWithABlankSecret(String profile) {
    runner
        .withPropertyValues("spring.profiles.active=" + profile, "jwt.secret= ")
        .run(context -> assertThat(context).getFailure().hasMessageContaining("missing"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"prod", "staging", "prod,dev", "compose,prod", ""})
  void refusesThePublishedSecretOutsideLocalProfiles(String profiles) {
    runner
        .withPropertyValues(
            "spring.profiles.active=" + profiles, "jwt.secret=" + JwtSecretGuard.PUBLISHED_SECRET)
        .run(
            context ->
                assertThat(context)
                    .getFailure()
                    .hasMessageContaining("published")
                    .hasMessageNotContaining(JwtSecretGuard.PUBLISHED_SECRET));
  }

  @ParameterizedTest
  @ValueSource(strings = {"dev", "test", "compose"})
  void acceptsThePublishedSecretInLocalProfiles(String profile) {
    runner
        .withPropertyValues(
            "spring.profiles.active=" + profile, "jwt.secret=" + JwtSecretGuard.PUBLISHED_SECRET)
        .run(context -> assertThat(context).hasNotFailed());
  }

  @Test
  void acceptsAPrivateSecretInProduction() {
    runner
        .withPropertyValues("spring.profiles.active=prod", "jwt.secret=" + PRIVATE_SECRET)
        .run(context -> assertThat(context).hasNotFailed().hasSingleBean(JwtUtil.class));
  }
}
