package com.chalkandtalk.board.internal;

import java.time.Instant;
import java.util.UUID;

/** A share link without its token (the {@code ShareLink} type of sharing section 2). */
public record ShareLinkView(
    UUID id,
    Instant createdAt,
    Instant expiresAt,
    Instant revokedAt,
    Instant lastAccessedAt,
    Status status) {

  /** Derived from {@code revokedAt} and {@code expiresAt}. */
  public enum Status {
    ACTIVE,
    EXPIRED,
    REVOKED
  }
}
