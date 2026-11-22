package com.chalkandtalk.identity.internal;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Sliding-window limit on failed logins, counted separately per email and per client IP (API
 * contract section 3).
 *
 * <p><strong>Known limitation:</strong> counters live in this JVM's memory. They reset when the
 * application restarts and are not shared between instances. That is acceptable for the single
 * instance deployment of phase 1; a multi-instance deployment needs a shared store (for example a
 * database table) instead.
 */
@Component
public class LoginRateLimiter {

  /** Upper bound on tracked keys, so a flood of distinct emails cannot exhaust memory. */
  private static final int MAX_TRACKED_KEYS = 100_000;

  private final Map<String, Deque<Instant>> failures = new ConcurrentHashMap<>();
  private final Clock clock;
  private final int maxFailures;
  private final Duration window;

  LoginRateLimiter(Clock clock, AuthProperties properties) {
    this.clock = clock;
    this.maxFailures = properties.loginMaxFailures();
    this.window = properties.loginFailureWindow();
  }

  /** Whether another attempt for this email or from this IP must be refused. */
  public boolean isBlocked(String normalizedEmail, String clientIp) {
    return recentFailures(emailKey(normalizedEmail)) >= maxFailures
        || recentFailures(ipKey(clientIp)) >= maxFailures;
  }

  public void recordFailure(String normalizedEmail, String clientIp) {
    if (failures.size() >= MAX_TRACKED_KEYS) {
      evictExpired();
    }
    Instant now = clock.instant();
    record(emailKey(normalizedEmail), now);
    record(ipKey(clientIp), now);
  }

  /** Clears the email counter after a successful login. The IP counter is kept. */
  public void recordSuccess(String normalizedEmail) {
    failures.remove(emailKey(normalizedEmail));
  }

  private void record(String key, Instant now) {
    failures.compute(
        key,
        (k, times) -> {
          Deque<Instant> deque = times == null ? new ArrayDeque<>() : times;
          prune(deque, now);
          deque.addLast(now);
          return deque;
        });
  }

  private int recentFailures(String key) {
    Instant now = clock.instant();
    Deque<Instant> result =
        failures.computeIfPresent(
            key,
            (k, times) -> {
              prune(times, now);
              return times.isEmpty() ? null : times;
            });
    return result == null ? 0 : result.size();
  }

  private void prune(Deque<Instant> times, Instant now) {
    Instant cutoff = now.minus(window);
    while (!times.isEmpty() && !times.peekFirst().isAfter(cutoff)) {
      times.pollFirst();
    }
  }

  private void evictExpired() {
    failures.keySet().forEach(this::recentFailures);
  }

  private static String emailKey(String email) {
    return "email:" + email;
  }

  private static String ipKey(String ip) {
    return "ip:" + ip;
  }
}
