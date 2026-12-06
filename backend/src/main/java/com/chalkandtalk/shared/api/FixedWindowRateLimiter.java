package com.chalkandtalk.shared.api;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Counts requests per key in fixed windows, for limits such as "120 requests per minute per IP".
 *
 * <p><strong>Known limitation:</strong> counters live in this JVM's memory, so they reset on
 * restart and are not shared between instances (like the login limiter).
 */
public final class FixedWindowRateLimiter {

  /** The outcome of {@link #tryAcquire}. {@code resetsAt} is when the current window ends. */
  public record Decision(boolean allowed, int limit, Instant resetsAt, long retryAfterSeconds) {}

  /** Upper bound on tracked keys, so a flood of distinct keys cannot exhaust memory. */
  static final int MAX_TRACKED_KEYS = 100_000;

  private record Window(long index, int count) {}

  private final Map<String, Window> windows = new ConcurrentHashMap<>();
  private final int limit;
  private final Duration window;
  private final Clock clock;

  public FixedWindowRateLimiter(int limit, Duration window, Clock clock) {
    if (limit < 1 || window.isNegative() || window.isZero()) {
      throw new IllegalArgumentException("limit and window must be positive");
    }
    this.limit = limit;
    this.window = window;
    this.clock = clock;
  }

  /** Counts one request for {@code key} and says whether it is within the limit. */
  public Decision tryAcquire(String key) {
    long now = clock.millis();
    long index = now / window.toMillis();
    if (windows.size() >= MAX_TRACKED_KEYS) {
      windows.values().removeIf(w -> w.index() < index);
    }
    Window current =
        windows.compute(
            key,
            (k, w) ->
                w == null || w.index() != index
                    ? new Window(index, 1)
                    : new Window(index, w.count() + 1));
    Instant resetsAt = Instant.ofEpochMilli((index + 1) * window.toMillis());
    long retryAfter = Math.max(1, (resetsAt.toEpochMilli() - now + 999) / 1000);
    return new Decision(current.count() <= limit, limit, resetsAt, retryAfter);
  }
}
