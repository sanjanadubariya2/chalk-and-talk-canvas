package com.chalkandtalk.ai.internal;

import java.time.Instant;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** Lets tests in other packages run the package-private clean-up jobs on demand. */
@Component
@Profile("test")
public class AiHousekeepingAccess {

  private final AiHousekeeping housekeeping;
  private final AiStore store;

  AiHousekeepingAccess(AiHousekeeping housekeeping, AiStore store) {
    this.housekeeping = housekeeping;
    this.store = store;
  }

  public int failStaleStreams() {
    return housekeeping.failStaleStreams();
  }

  /** The scheduled retention job; {@code 0} when no retention is configured. */
  public int purgeExpired() {
    return housekeeping.purgeExpired();
  }

  /** The retention job's statement, with an explicit cutoff. */
  public int purgeUpdatedBefore(Instant cutoff) {
    return store.purgeUpdatedBefore(cutoff);
  }
}
