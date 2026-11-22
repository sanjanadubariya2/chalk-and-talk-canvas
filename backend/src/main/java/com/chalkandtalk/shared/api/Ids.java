package com.chalkandtalk.shared.api;

import java.security.SecureRandom;
import java.time.Clock;
import java.util.UUID;

/**
 * Application-generated primary keys: UUID version 7 (RFC 9562), as required by database-design.md
 * section 1. Time-ordered IDs keep B-tree inserts local.
 */
public final class Ids {

  private static final SecureRandom RANDOM = new SecureRandom();
  private static final long VERSION_7 = 0x7000L;
  private static final long VARIANT_RFC = 0x8000_0000_0000_0000L;

  private Ids() {}

  /** A new UUID v7 using the system UTC clock. */
  public static UUID newId() {
    return newId(Clock.systemUTC());
  }

  /** A new UUID v7 whose 48-bit timestamp comes from {@code clock}. */
  public static UUID newId(Clock clock) {
    long millis = clock.millis() & 0xFFFF_FFFF_FFFFL;
    long msb = (millis << 16) | VERSION_7 | (RANDOM.nextLong() & 0x0FFFL);
    long lsb = (RANDOM.nextLong() & 0x3FFF_FFFF_FFFF_FFFFL) | VARIANT_RFC;
    return new UUID(msb, lsb);
  }
}
