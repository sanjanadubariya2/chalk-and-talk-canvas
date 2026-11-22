package com.chalkandtalk.board.internal;

import java.time.Instant;

/** Result of a successful document save: the new revision and when it was written. */
public record SavedRevision(long revision, Instant updatedAt) {}
