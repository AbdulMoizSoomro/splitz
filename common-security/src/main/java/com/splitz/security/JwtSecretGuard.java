package com.splitz.security;

import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.io.DecodingException;
import java.util.Arrays;
import java.util.Set;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Stops startup when the JWT signing key is missing, or is the one published in this repository
 * while any profile other than the local ones is active. Anyone can sign a token with the published
 * key, for any user and any role.
 *
 * <p>It is a bean factory post-processor so that it runs before any other bean is created, and its
 * message is not hidden behind a database or key-parsing error.
 */
@Component
public class JwtSecretGuard implements BeanFactoryPostProcessor, EnvironmentAware {

  /** The default in application-dev, application-compose and application-test. Not a secret. */
  static final String PUBLISHED_SECRET =
      "c2RqZmhzZGZoc2Rma3NkZmtzZGZrc2Rma3Nka3Nka3Nka3Nka3Nka3Nka3Nka3Nka3Nka3Nka3Nka3Nk";

  private static final Set<String> LOCAL_PROFILES = Set.of("dev", "test", "compose");

  private static final String HOW_TO_FIX =
      " Set JWT_SECRET to a private key, the same one for user-service and expense-service."
          + " Generate one with: openssl rand -base64 64 | tr -d '\\n'";

  private Environment environment;

  @Override
  public void setEnvironment(Environment environment) {
    this.environment = environment;
  }

  @Override
  public void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory) {
    String secret = environment.getProperty("jwt.secret");
    if (secret == null || secret.isBlank()) {
      throw new IllegalStateException("JWT_SECRET is missing." + HOW_TO_FIX);
    }
    if (isPublished(secret) && !onlyLocalProfilesActive()) {
      throw new IllegalStateException(
          "JWT_SECRET is the key published in the Splitz repository, which is allowed only in the"
              + " dev, test and compose profiles."
              + HOW_TO_FIX);
    }
  }

  private boolean onlyLocalProfilesActive() {
    String[] active = environment.getActiveProfiles();
    return active.length > 0 && LOCAL_PROFILES.containsAll(Arrays.asList(active));
  }

  /** Compares decoded keys, because different Base64 text can stand for the same key. */
  private static boolean isPublished(String secret) {
    try {
      return Arrays.equals(
          Decoders.BASE64.decode(secret), Decoders.BASE64.decode(PUBLISHED_SECRET));
    } catch (DecodingException e) {
      return false; // Not the published key. JwtUtil rejects it as malformed.
    }
  }
}
