package com.chalkandtalk.shared.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** {@link FixedWindowRateLimiter} and {@link RequestPaths}. */
class SharingSupportTest {

  /** A clock the test moves by hand. */
  static final class MutableClock extends Clock {
    Instant now;

    MutableClock(Instant now) {
      this.now = now;
    }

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

  @Test
  void allowsUpToTheLimitPerWindowAndKey() {
    MutableClock clock = new MutableClock(Instant.parse("2026-12-06T10:00:10Z"));
    FixedWindowRateLimiter limiter = new FixedWindowRateLimiter(3, Duration.ofMinutes(1), clock);

    for (int i = 0; i < 3; i++) {
      assertThat(limiter.tryAcquire("a").allowed()).isTrue();
    }
    FixedWindowRateLimiter.Decision refused = limiter.tryAcquire("a");
    assertThat(refused.allowed()).isFalse();
    assertThat(refused.limit()).isEqualTo(3);
    assertThat(refused.resetsAt()).isEqualTo(Instant.parse("2026-12-06T10:01:00Z"));
    assertThat(refused.retryAfterSeconds()).isEqualTo(50);
    assertThat(limiter.tryAcquire("b").allowed()).as("other keys are separate").isTrue();

    clock.now = Instant.parse("2026-12-06T10:01:00Z");
    assertThat(limiter.tryAcquire("a").allowed()).as("a new window").isTrue();
  }

  @Test
  void redactsShareTokensFromPaths() {
    assertThat(RequestPaths.redact("/api/v1/shared/abcDEF_-123/document"))
        .isEqualTo("/api/v1/shared/redacted/document");
    assertThat(RequestPaths.redact("/api/v1/shared/abc")).isEqualTo("/api/v1/shared/redacted");
    assertThat(RequestPaths.redact("/api/v1/boards/1")).isEqualTo("/api/v1/boards/1");
    assertThat(RequestPaths.redact(null)).isNull();
  }
}
