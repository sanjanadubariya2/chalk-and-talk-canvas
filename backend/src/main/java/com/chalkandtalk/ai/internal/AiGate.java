package com.chalkandtalk.ai.internal;

import com.chalkandtalk.shared.api.FeatureAvailability;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
 */
@Component
public class AiGate implements FeatureAvailability {

  /** The test stub's identifier. */
  static final String STUB = "stub";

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
    this.provider = selected;
    log.info(
        "AI assistant {}",
        provider == null ? "disabled" : "enabled (provider " + provider.id() + ")");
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
