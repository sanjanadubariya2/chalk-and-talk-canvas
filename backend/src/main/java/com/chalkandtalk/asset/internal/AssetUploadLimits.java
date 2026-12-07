package com.chalkandtalk.asset.internal;

import com.chalkandtalk.shared.api.FixedWindowRateLimiter;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Per-user upload limits on {@code POST /assets} (API contract section 5): uploads per hour, and
 * uploaded bytes per UTC day. Over either limit the upload is refused with {@code 429 RATE_LIMITED}
 * and the CC-2 members. Every upload attempt counts toward the hourly limit; bytes count when the
 * attempt is within both limits, using the received file size. In memory, per instance, like the
 * login, AI and sharing limits. Board thumbnails (A3-T8) are not counted: they have their own
 * endpoint and size cap.
 */
@Component
class AssetUploadLimits {

  private final FixedWindowRateLimiter uploads;
  private final FixedWindowRateLimiter bytes;

  AssetUploadLimits(AssetUploadProperties properties, Clock clock) {
    if (properties.bytesPerDay().toBytes() < 1) {
      throw new IllegalStateException("chalkandtalk.assets.uploads.bytes-per-day must be positive");
    }
    this.uploads = new FixedWindowRateLimiter(properties.perHour(), Duration.ofHours(1), clock);
    this.bytes =
        new FixedWindowRateLimiter(properties.bytesPerDay().toBytes(), Duration.ofDays(1), clock);
  }

  /** Counts one upload of {@code size} bytes by {@code ownerId}, or refuses it with 429. */
  void acquire(UUID ownerId, long size) {
    String key = ownerId.toString();
    FixedWindowRateLimiter.Decision count = uploads.tryAcquire(key);
    if (!count.allowed()) {
      throw count.rejection("Too many uploads. Try again later.");
    }
    FixedWindowRateLimiter.Decision volume = bytes.tryAcquire(key, size);
    if (!volume.allowed()) {
      throw volume.rejection("The daily upload allowance is used up. Try again tomorrow (UTC).");
    }
  }
}
