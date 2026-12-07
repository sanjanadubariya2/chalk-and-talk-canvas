package com.chalkandtalk.ai.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/**
 * The enablement rule of AI contract section 2.2 and the test-only stub guard (section 15, Q14).
 */
class AiGateTest {

  private static final AiProvider KEYED =
      new AiProvider() {
        @Override
        public String id() {
          return "keyed";
        }

        @Override
        public Result stream(Request request, Sink sink) {
          throw new UnsupportedOperationException();
        }
      };

  @Test
  void disabledWithoutAProvider() {
    assertThat(gate(null, "m", "k", List.of(KEYED), "default").enabled()).isFalse();
  }

  @Test
  void disabledForAnUnknownProviderEvenWithModelAndKey() {
    assertThat(gate("openai", "m", "k", List.of(KEYED), "default").enabled()).isFalse();
  }

  @Test
  void disabledWithoutAModelOrAKey() {
    assertThat(gate("keyed", " ", "k", List.of(KEYED), "default").enabled()).isFalse();
    assertThat(gate("keyed", "m", "", List.of(KEYED), "default").enabled()).isFalse();
  }

  @Test
  void enabledOnlyWithProviderModelAndKey() {
    AiGate gate = gate(" Keyed ", "m", "k", List.of(KEYED), "default");
    assertThat(gate.enabled()).isTrue();
    assertThat(gate.feature()).isEqualTo("ai");
    assertThat(gate.provider()).isSameAs(KEYED);
  }

  @Test
  void theStubIsRefusedOutsideTheTestProfile() {
    assertThatThrownBy(() -> gate("stub", "m", null, List.of(), "default"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("test profile");
    assertThatThrownBy(() -> gate("stub", "m", null, List.of(), "prod"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void theKeyIsNeverPrinted() {
    assertThat(properties("keyed", "m", "placeholder-value").toString())
        .doesNotContain("placeholder-value")
        .contains("<set>");
  }

  private static AiGate gate(
      String provider, String model, String key, List<AiProvider> providers, String profile) {
    MockEnvironment environment = new MockEnvironment();
    environment.setActiveProfiles(profile);
    return new AiGate(properties(provider, model, key), providers, environment);
  }

  private static AiProperties properties(String provider, String model, String key) {
    return new AiProperties(
        provider,
        model,
        key,
        4000,
        10,
        2,
        300_000,
        null,
        30,
        120,
        30,
        null,
        Duration.ofSeconds(15));
  }
}
