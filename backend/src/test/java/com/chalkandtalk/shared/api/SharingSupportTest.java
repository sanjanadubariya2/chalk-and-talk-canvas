package com.chalkandtalk.shared.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.MutableClock;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** {@link FixedWindowRateLimiter}, {@link SpaPaths} and {@link RequestPaths}. */
class SharingSupportTest {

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
  void amountsAreAddedOnlyWhileTheyFitAndADayIsAUtcDay() {
    MutableClock clock = new MutableClock(Instant.parse("2026-12-06T23:00:00Z"));
    FixedWindowRateLimiter limiter = new FixedWindowRateLimiter(1_000, Duration.ofDays(1), clock);

    assertThat(limiter.tryAcquire("u", 600).allowed()).isTrue();
    FixedWindowRateLimiter.Decision refused = limiter.tryAcquire("u", 500);
    assertThat(refused.allowed()).isFalse();
    assertThat(refused.limit()).isEqualTo(1_000);
    assertThat(refused.resetsAt()).isEqualTo(Instant.parse("2026-12-07T00:00:00Z"));
    assertThat(refused.retryAfterSeconds()).isEqualTo(3_600);
    // The refused amount was not added, so what still fits is accepted.
    assertThat(limiter.tryAcquire("u", 400).allowed()).isTrue();
    assertThat(limiter.tryAcquire("u", 1).allowed()).isFalse();
    assertThat(limiter.tryAcquire("other", 1_000).allowed()).as("per key").isTrue();
    assertThat(limiter.tryAcquire("big", 1_001).allowed()).as("larger than the limit").isFalse();
    assertThat(limiter.tryAcquire("big", Long.MAX_VALUE).allowed()).as("no overflow").isFalse();

    clock.now = Instant.parse("2026-12-07T00:00:00Z");
    assertThat(limiter.tryAcquire("u", 1_000).allowed()).as("the next UTC day").isTrue();
  }

  @Test
  void refusedSingleRequestsKeepCountingUntilTheWindowEnds() {
    MutableClock clock = new MutableClock(Instant.parse("2026-12-06T10:00:00Z"));
    FixedWindowRateLimiter limiter = new FixedWindowRateLimiter(2, Duration.ofHours(1), clock);
    limiter.tryAcquire("ip");
    limiter.tryAcquire("ip");
    for (int i = 0; i < 5; i++) {
      assertThat(limiter.tryAcquire("ip").allowed()).isFalse();
    }
    FixedWindowRateLimiter.Decision refused = limiter.tryAcquire("ip");
    ApiException problem = refused.rejection("Slow down.");
    assertThat(problem.code()).isEqualTo(ErrorCode.RATE_LIMITED);
    assertThat(problem.properties())
        .containsEntry("limit", 2L)
        .containsEntry("retryAfterSeconds", 3_600L)
        .containsEntry("resetsAt", "2026-12-06T11:00:00Z");
  }

  @Test
  void webAppPathsExcludeTheServerPrefixes() {
    assertThat(SpaPaths.isWebAppPath("/")).isTrue();
    assertThat(SpaPaths.isWebAppPath("/boards/123")).isTrue();
    assertThat(SpaPaths.isWebAppPath("/s/token")).isTrue();
    assertThat(SpaPaths.isWebAppPath("/apiary")).isTrue();
    assertThat(SpaPaths.isWebAppPath("/api")).isFalse();
    assertThat(SpaPaths.isWebAppPath("/api/v1/boards")).isFalse();
    assertThat(SpaPaths.isWebAppPath("/actuator")).isFalse();
    assertThat(SpaPaths.isWebAppPath("/actuator/health")).isFalse();
    assertThat(SpaPaths.isWebAppPath("/v3/api-docs")).isFalse();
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
