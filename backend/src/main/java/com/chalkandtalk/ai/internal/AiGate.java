package com.chalkandtalk.ai.internal;

import com.chalkandtalk.shared.api.FeatureAvailability;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Decides once, at startup, whether the AI assistant is enabled (AI contract section 2.2): only
 * when {@code AI_PROVIDER} names an adapter that exists in this application, {@code AI_MODEL} is
 * set, and {@code AI_API_KEY} is set if the adapter needs one. Otherwise every gated endpoint
 * returns {@code 503 FEATURE_DISABLED} and capabilities report {@code features.ai: false}.
 *
 * <p>The only adapter today is the test stub, which exists only in the test profile. Configuring
 * {@code AI_PROVIDER=stub} anywhere else stops startup, so a stub can never be presented as a
 * working assistant.
 *
 * <p>An enabled assistant also needs {@code spring.mvc.async.request-timeout} to be at least {@link
 * #ASYNC_HEADROOM} longer than {@code AI_REQUEST_TIMEOUT_SECONDS}, so the stream always ends itself
 * (with a stored message and a terminal event) before the container times the request out. Startup
 * fails otherwise.
 */
@Component
public class AiGate implements FeatureAvailability {

  /** The test stub's identifier. */
  static final String STUB = "stub";

  /** The async request timeout property (contract section 13). */
  static final String ASYNC_TIMEOUT_PROPERTY = "spring.mvc.async.request-timeout";

  /**
   * How much longer than the AI request timeout the async timeout must be: the provider's cancel
   * grace, the final database writes and one heartbeat interval of slack.
   */
  static final Duration ASYNC_HEADROOM = Duration.ofSeconds(15);

  private static final Logger log = LoggerFactory.getLogger(AiGate.class);

  private final AiProperties properties;
  private final AiProvider provider;

  AiGate(AiProperties properties, List<AiProvider> providers, Environment environment) {
    this.properties = properties;
    String id = properties.providerId();
    if (id.equals(STUB) && !Arrays.asList(environment.getActiveProfiles()).contains("test")) {
      throw new IllegalStateException(
          "AI_PROVIDER=stub is only allowed in the test profile. Unset AI_PROVIDER to disable AI.");
    }
    Optional<AiProvider> match =
        id.isEmpty()
            ? Optional.empty()
            : providers.stream().filter(p -> p.id().equals(id)).findFirst();
    if (!id.isEmpty() && match.isEmpty()) {
      log.warn("AI_PROVIDER '{}' is not a supported provider; the AI assistant is disabled.", id);
    }
    AiProvider selected = match.orElse(null);
    if (selected != null && !properties.hasModel()) {
      log.warn("AI_MODEL is not set; the AI assistant is disabled.");
      selected = null;
    }
    if (selected != null && selected.requiresApiKey() && !properties.hasApiKey()) {
      log.warn("AI_API_KEY is not set; the AI assistant is disabled.");
      selected = null;
    }
    if (selected != null) {
      checkAsyncTimeout(properties, environment);
    }
    this.provider = selected;
    log.info(
        "AI assistant {}",
        provider == null ? "disabled" : "enabled (provider " + provider.id() + ")");
  }

  private static void checkAsyncTimeout(AiProperties properties, Environment environment) {
    String value = environment.getProperty(ASYNC_TIMEOUT_PROPERTY);
    Duration required = properties.requestTimeout().plus(ASYNC_HEADROOM);
    Duration configured;
    try {
      configured = value == null || value.isBlank() ? null : DurationStyle.detectAndParse(value);
    } catch (IllegalArgumentException e) {
      configured = null;
    }
    if (configured == null || configured.compareTo(required) < 0) {
      throw new IllegalStateException(
          ASYNC_TIMEOUT_PROPERTY
              + " is "
              + (value == null ? "not set" : value)
              + "; with AI_REQUEST_TIMEOUT_SECONDS="
              + properties.requestTimeoutSeconds()
              + " it must be at least "
              + required.toSeconds()
              + "s.");
    }
  }

  @Override
  public String feature() {
    return "ai";
  }

  @Override
  public boolean enabled() {
    return provider != null;
  }

  /** The configured adapter; only call when {@link #enabled()}. */
  AiProvider provider() {
    if (provider == null) {
      throw new IllegalStateException("The AI assistant is disabled");
    }
    return provider;
  }

  String model() {
    return properties.model().trim();
  }
}
