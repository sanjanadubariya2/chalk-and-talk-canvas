package com.chalkandtalk.identity.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.MutableClock;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class LoginRateLimiterTest {

  private final MutableClock clock = new MutableClock(Instant.parse("2026-11-21T10:00:00Z"));
  private final LoginRateLimiter limiter =
      new LoginRateLimiter(clock, new AuthProperties(10, Duration.ofMinutes(15), 50, true));

  @Test
  void blocksAnEmailAfterTenFailuresFromAnyIps() {
    for (int i = 0; i < 9; i++) {
      limiter.recordFailure("a@x.test", "10.0.0." + i);
    }
    assertThat(limiter.isBlocked("a@x.test", "10.9.9.9")).isFalse();
    limiter.recordFailure("a@x.test", "10.0.0.99");
    assertThat(limiter.isBlocked("a@x.test", "10.9.9.9")).isTrue();
    assertThat(limiter.isBlocked("b@x.test", "10.9.9.9")).isFalse();
  }

  @Test
  void blocksAnIpAfterTenFailuresForAnyEmails() {
    for (int i = 0; i < 10; i++) {
      limiter.recordFailure("user" + i + "@x.test", "10.1.1.1");
    }
    assertThat(limiter.isBlocked("fresh@x.test", "10.1.1.1")).isTrue();
    assertThat(limiter.isBlocked("fresh@x.test", "10.1.1.2")).isFalse();
  }

  @Test
  void failuresExpireAfterTheWindow() {
    for (int i = 0; i < 10; i++) {
      limiter.recordFailure("a@x.test", "10.0.0.1");
    }
    clock.now = clock.now.plus(Duration.ofMinutes(15));
    assertThat(limiter.isBlocked("a@x.test", "10.0.0.1")).isFalse();
  }

  @Test
  void successClearsTheEmailCounterButNotTheIpCounter() {
    for (int i = 0; i < 10; i++) {
      limiter.recordFailure("a@x.test", "10.0.0.1");
    }
    limiter.recordSuccess("a@x.test");
    assertThat(limiter.isBlocked("a@x.test", "10.0.0.2")).isFalse();
    assertThat(limiter.isBlocked("other@x.test", "10.0.0.1")).isTrue();
  }
}
