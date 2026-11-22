package com.chalkandtalk.board.api;

import java.time.Instant;
import java.util.UUID;

/**
 * Published after a board is soft-deleted (API contract section 4). Other modules react to it, for
 * example {@code curriculum} unlinks lessons (module-boundaries section 4).
 */
public record BoardDeleted(UUID boardId, UUID ownerId, Instant deletedAt) {}
