package com.chalkandtalk.ai.internal;

import com.chalkandtalk.board.api.BoardDeleted;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Background upkeep of AI data:
 *
 * <ul>
 *   <li>{@link BoardDeleted}: the owner's conversations for the board lose their board (contract
 *       section 12.3); they stay readable and refuse new messages with {@code BOARD_UNAVAILABLE}.
 *       Synchronous, in the publishing transaction (section 15, Q11).
 *   <li>Stale streams: at startup and every 10 minutes, STREAMING messages older than the request
 *       timeout are marked FAILED (sections 6.1 and 15, Q13). After a crash nothing else would end
 *       them, and they would block the conversation.
 *   <li>Retention: when {@code AI_CONVERSATION_RETENTION_DAYS} is set, conversations not updated
 *       for that many days are purged daily (section 4.5). Usage rows are kept.
 * </ul>
 */
@Component
class AiHousekeeping {

  private static final Logger log = LoggerFactory.getLogger(AiHousekeeping.class);

  private final AiStore store;
  private final AiProperties properties;
  private final Clock clock;

  AiHousekeeping(AiStore store, AiProperties properties, Clock clock) {
    this.store = store;
    this.properties = properties;
    this.clock = clock;
  }

  @EventListener
  void on(BoardDeleted event) {
    store.detachBoard(event.boardId(), event.ownerId());
  }

  @EventListener(ApplicationReadyEvent.class)
  void atStartup() {
    failStaleStreams();
  }

  @Scheduled(fixedDelayString = "PT10M", initialDelayString = "PT10M")
  void scheduledStaleStreams() {
    failStaleStreams();
  }

  @Scheduled(cron = "${chalkandtalk.ai.retention-cron:0 41 4 * * *}")
  void scheduledRetention() {
    purgeExpired();
  }

  /**
   * @return how many messages were marked FAILED
   */
  int failStaleStreams() {
    try {
      // A live stream ends itself at the request timeout; anything older was orphaned. If a stream
      // finishes at the same moment, its own conditional update loses and the FAILED state stays.
      Instant cutoff = clock.instant().minus(properties.requestTimeout());
      int failed = store.failStaleStreams(cutoff);
      if (failed > 0) {
        log.warn("Marked {} stale AI stream(s) as failed", failed);
      }
      return failed;
    } catch (RuntimeException e) {
      log.error("Stale AI stream clean-up failed; it runs again in 10 minutes", e);
      return 0;
    }
  }

  /**
   * @return how many conversations were purged; 0 when retention is not configured
   */
  int purgeExpired() {
    Integer days = properties.conversationRetentionDays();
    if (days == null) {
      return 0;
    }
    try {
      int purged = store.purgeUpdatedBefore(clock.instant().minus(Duration.ofDays(days)));
      log.info("AI retention: {} conversation(s) older than {} days purged", purged, days);
      return purged;
    } catch (RuntimeException e) {
      log.error("AI retention purge failed; it runs again tomorrow", e);
      return 0;
    }
  }
}
