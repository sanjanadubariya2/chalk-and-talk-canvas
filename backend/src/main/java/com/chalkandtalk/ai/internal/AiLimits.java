package com.chalkandtalk.ai.internal;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * The per-user limits of AI contract section 11, checked in the contract's order and counted only
 * for requests that pass every check (section 2.3).
 *
 * <p>The per-minute, per-hour and concurrency counters are in memory: v1 runs one backend instance
 * (ADR-001, contract section 11.3), so they reset on restart and are not shared between instances.
 * Daily token usage is persisted in {@code ai_usage_daily}.
 */
@Component
class AiLimits {

  static final Duration MINUTE = Duration.ofMinutes(1);
  static final Duration HOUR = Duration.ofHours(1);

  /** Upper bound on tracked users per window map before idle entries are dropped. */
  static final int MAX_TRACKED_USERS = 100_000;

  /** {@code retryAfterSeconds} for {@code CONCURRENT_STREAMS}, which has no reset time. */
  static final long CONCURRENT_RETRY_SECONDS = 5;

  private final AiProperties properties;
  private final AiStore store;
  private final Clock clock;

  private final Map<UUID, Deque<Instant>> messages = new HashMap<>();
  private final Map<UUID, Deque<Instant>> conversations = new HashMap<>();
  private final Map<UUID, Integer> openStreams = new ConcurrentHashMap<>();

  AiLimits(AiProperties properties, AiStore store, Clock clock) {
    this.properties = properties;
    this.store = store;
    this.clock = clock;
  }

  /** The current quota numbers for {@code done.quota}. */
  record Quota(long dailyTokenLimit, long dailyTokensUsed, Instant resetsAt) {}

  /** An acquired stream slot. Release it exactly once, in a {@code finally} block. */
  public interface Slot extends AutoCloseable {
    @Override
    void close();

    /**
     * The message was not accepted after all (a later {@code 409}): releases the slot and removes
     * it from the per-minute count, which counts only accepted requests (section 2.3).
     */
    void reject();
  }

  /**
   * Admits one message: checks messages per minute, concurrent streams, the daily quota and the
   * optional service quota, in that order, and only then records the message and takes a stream
   * slot.
   *
   * @throws ApiException {@code 429 RATE_LIMITED} with the contract's {@code limit} value
   */
  Slot admitMessage(UUID ownerId) {
    Instant now = clock.instant();
    // Database reads happen outside the lock; the quota is a pre-stream check only (section 11.1).
    LocalDate today = today(now);
    long used = store.usedTokens(ownerId, today);
    Long serviceQuota = properties.serviceDailyTokenQuota();
    long serviceUsed = serviceQuota == null ? 0 : store.serviceUsedTokens(today);
    synchronized (this) {
      Deque<Instant> recent = window(messages, ownerId, now, MINUTE);
      if (recent.size() >= properties.rateLimitPerMinute()) {
        Instant resetsAt = recent.peekFirst().plus(MINUTE);
        throw limited("REQUESTS_PER_MINUTE", "Too many AI requests per minute", now, resetsAt);
      }
      int open = openStreams.getOrDefault(ownerId, 0);
      if (open >= properties.maxConcurrentStreams()) {
        throw limited(
            "CONCURRENT_STREAMS", "Too many AI replies are being written at once", now, null);
      }
      if (used >= properties.dailyTokenQuota()) {
        throw limited("DAILY_TOKENS", "Daily AI token quota reached", now, nextUtcMidnight(now));
      }
      if (serviceQuota != null && serviceUsed >= serviceQuota) {
        throw limited(
            "SERVICE_DAILY_TOKENS",
            "The AI assistant has reached its daily limit",
            now,
            nextUtcMidnight(now));
      }
      recent.addLast(now);
      openStreams.merge(ownerId, 1, Integer::sum);
    }
    return new Slot() {
      private boolean released;
      private boolean rejected;

      @Override
      public synchronized void close() {
        if (!released) {
          released = true;
          openStreams.computeIfPresent(ownerId, (k, n) -> n <= 1 ? null : n - 1);
        }
      }

      @Override
      public void reject() {
        synchronized (AiLimits.this) {
          synchronized (this) {
            if (!rejected) {
              rejected = true;
              Deque<Instant> recent = messages.get(ownerId);
              if (recent != null) {
                recent.removeLastOccurrence(now);
              }
            }
          }
        }
        close();
      }
    };
  }

  /** Admits one new conversation (contract section 11: {@code CONVERSATIONS_PER_HOUR}). */
  synchronized void admitConversation(UUID ownerId) {
    Instant now = clock.instant();
    Deque<Instant> recent = window(conversations, ownerId, now, HOUR);
    if (recent.size() >= properties.conversationsPerHour()) {
      throw limited(
          "CONVERSATIONS_PER_HOUR",
          "Too many AI conversations created",
          now,
          recent.peekFirst().plus(HOUR));
    }
    recent.addLast(now);
  }

  /** The owner's quota after a reply was recorded. */
  Quota quota(UUID ownerId) {
    Instant now = clock.instant();
    return new Quota(
        properties.dailyTokenQuota(), store.usedTokens(ownerId, today(now)), nextUtcMidnight(now));
  }

  static LocalDate today(Instant now) {
    return LocalDate.ofInstant(now, ZoneOffset.UTC);
  }

  static Instant nextUtcMidnight(Instant now) {
    return today(now).plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
  }

  private static Deque<Instant> window(
      Map<UUID, Deque<Instant>> windows, UUID ownerId, Instant now, Duration length) {
    Instant cutoff = now.minus(length);
    if (windows.size() >= MAX_TRACKED_USERS) {
      windows.values().removeIf(d -> d.isEmpty() || !d.peekLast().isAfter(cutoff));
    }
    Deque<Instant> recent = windows.computeIfAbsent(ownerId, k -> new ArrayDeque<>());
    while (!recent.isEmpty() && !recent.peekFirst().isAfter(cutoff)) {
      recent.pollFirst();
    }
    return recent;
  }

  private static ApiException limited(String limit, String detail, Instant now, Instant resetsAt) {
    Map<String, Object> members = new LinkedHashMap<>();
    members.put("limit", limit);
    if (resetsAt != null) {
      long millis = Duration.between(now, resetsAt).toMillis();
      members.put("retryAfterSeconds", Math.max(1, (millis + 999) / 1000));
      members.put("resetsAt", resetsAt.toString());
    } else {
      // A stream slot frees when another reply ends; there is no fixed reset time.
      members.put("retryAfterSeconds", CONCURRENT_RETRY_SECONDS);
    }
    return new ApiException(ErrorCode.RATE_LIMITED, detail, members);
  }
}
