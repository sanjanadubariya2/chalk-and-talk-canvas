package com.chalkandtalk.board.internal;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keeps the newest {@link BoardRevisionProperties#retain()} snapshots per board (database 3.2). */
@Component
class RevisionRetentionJob {

  private static final Logger log = LoggerFactory.getLogger(RevisionRetentionJob.class);

  private final RevisionStore revisions;
  private final BoardRevisionProperties properties;

  RevisionRetentionJob(RevisionStore revisions, BoardRevisionProperties properties) {
    this.revisions = revisions;
    this.properties = properties;
  }

  @Scheduled(cron = "${chalkandtalk.boards.revisions.prune-cron}")
  void scheduledPrune() {
    try {
      log.info("Revision retention: {} old snapshot(s) deleted", prune());
    } catch (RuntimeException e) {
      log.error("Revision retention failed; it runs again on the next schedule", e);
    }
  }

  /**
   * @return how many snapshots were deleted
   */
  int prune() {
    return revisions.prune(properties.retain());
  }
}
