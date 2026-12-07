package com.chalkandtalk.ai.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.chalkandtalk.shared.api.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The per-minute counter counts only accepted requests (AI contract section 2.3, A3-T7 review): a
 * message admitted by the limiter but then refused by the re-checks in the transaction (a {@code
 * 409}) is un-counted.
 */
class AiLimitsTest {

  private final AiStore store = mock(AiStore.class);
  private final Clock clock = Clock.fixed(Instant.parse("2026-12-07T10:00:00Z"), ZoneOffset.UTC);
  private final AiLimits limits = new AiLimits(properties(2), store, clock);
  private final UUID owner = UUID.randomUUID();

  AiLimitsTest() {
    when(store.usedTokens(any(), any())).thenReturn(0L);
  }

  @Test
  void aRejectedMessageIsNotCounted() {
    limits.admitMessage(owner).reject();
    limits.admitMessage(owner).reject();
    // Two rejected; the limit of 2 per minute is still unused.
    limits.admitMessage(owner).close();
    limits.admitMessage(owner).close();
    assertThatThrownBy(() -> limits.admitMessage(owner))
        .isInstanceOf(ApiException.class)
        .hasMessageContaining("per minute");
  }

  @Test
  void rejectReleasesTheStreamSlotAndIsIdempotent() {
    AiLimits.Slot slot = limits.admitMessage(owner);
    slot.reject();
    slot.reject();
    slot.close();
    // One accepted request so far would be 1 of 2; nothing is counted and no slot is held.
    AiLimits.Slot first = limits.admitMessage(owner);
    AiLimits.Slot second = limits.admitMessage(owner);
    assertThat(first).isNotSameAs(second);
    first.close();
    second.close();
  }

  private static AiProperties properties(int perMinute) {
    return new AiProperties(
        "stub",
        "m",
        null,
        4000,
        perMinute,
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
