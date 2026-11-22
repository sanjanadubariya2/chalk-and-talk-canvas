package com.chalkandtalk.identity.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class LoginRateLimiterTest {

  /** A clock that tests can move forward. */
  static final class MutableClock extends Clock {
    Instant now = Instant.parse("2026-11-21T10:00:00Z");

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }

  private final MutableClock clock = new MutableClock();
  private final LoginRateLimiter limiter =
      new LoginRateLimiter(clock, new AuthProperties(10, Duration.ofMinutes(15), true));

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
