package com.chalkandtalk.shared.api;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Counts requests (or amounts, such as uploaded bytes) per key in fixed windows, for limits such as
 * "120 requests per minute per IP" or "1 GiB per UTC day per user". Windows are aligned to the
 * epoch, so a one-day window is a UTC day.
 *
 * <p><strong>Known limitation:</strong> counters live in this JVM's memory, so they reset on
 * restart and are not shared between instances (like the login limiter).
 */
public final class FixedWindowRateLimiter {

  /** The outcome of {@link #tryAcquire}. {@code resetsAt} is when the current window ends. */
  public record Decision(boolean allowed, long limit, Instant resetsAt, long retryAfterSeconds) {

    /**
     * The {@code 429 RATE_LIMITED} problem for a refused decision, with the CC-2 members {@code
     * limit}, {@code retryAfterSeconds} and {@code resetsAt} (API contract section 1); the advice
     * adds the {@code Retry-After} header.
     */
    public ApiException rejection(String detail) {
      Map<String, Object> members = new LinkedHashMap<>();
      members.put("limit", limit);
      members.put("retryAfterSeconds", retryAfterSeconds);
      members.put("resetsAt", resetsAt.toString());
      return new ApiException(ErrorCode.RATE_LIMITED, detail, members);
    }
  }

  /** Upper bound on tracked keys, so a flood of distinct keys cannot exhaust memory. */
  static final int MAX_TRACKED_KEYS = 100_000;

  private record Window(long index, long count) {}

  private final Map<String, Window> windows = new ConcurrentHashMap<>();
  private final long limit;
  private final Duration window;
  private final Clock clock;

  public FixedWindowRateLimiter(long limit, Duration window, Clock clock) {
    if (limit < 1 || window.isNegative() || window.isZero()) {
      throw new IllegalArgumentException("limit and window must be positive");
    }
    this.limit = limit;
    this.window = window;
    this.clock = clock;
  }

  /**
   * Counts one request for {@code key} and says whether it is within the limit. Refused requests
   * count too, so a client that keeps retrying stays refused until the window ends.
   */
  public Decision tryAcquire(String key) {
    return acquire(key, 1, true);
  }

  /**
   * Adds {@code amount} (for example a file's bytes) to {@code key}'s total if the total stays
   * within the limit. A refused amount is not added, so one oversized request does not use up the
   * rest of the window.
   */
  public Decision tryAcquire(String key, long amount) {
    if (amount < 0) {
      throw new IllegalArgumentException("amount must not be negative");
    }
    return acquire(key, amount, false);
  }

  private Decision acquire(String key, long amount, boolean countRefused) {
    long now = clock.millis();
    long index = now / window.toMillis();
    if (windows.size() >= MAX_TRACKED_KEYS) {
      windows.values().removeIf(w -> w.index() < index);
    }
    boolean[] allowed = new boolean[1];
    windows.compute(
        key,
        (k, w) -> {
          long before = w == null || w.index() != index ? 0 : w.count();
          long after = before > limit - amount ? limit + 1 : before + amount;
          allowed[0] = after <= limit;
          return new Window(
              index, allowed[0] || countRefused ? Math.min(after, limit + 1) : before);
        });
    Instant resetsAt = Instant.ofEpochMilli((index + 1) * window.toMillis());
    long retryAfter = Math.max(1, (resetsAt.toEpochMilli() - now + 999) / 1000);
    return new Decision(allowed[0], limit, resetsAt, retryAfter);
  }
}
