package com.chalkandtalk.board.internal;

import java.time.Instant;

/** A revision snapshot's identity, for the revision list. */
public record RevisionSummary(long revision, Instant createdAt) {}
