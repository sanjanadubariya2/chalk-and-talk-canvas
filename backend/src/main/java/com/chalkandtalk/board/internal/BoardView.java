package com.chalkandtalk.board.internal;

import java.time.Instant;
import java.util.UUID;

/**
 * Read model of a board: metadata plus the current document revision. {@code pageCount} is only
 * loaded for single-board reads; list queries leave it {@code null} to avoid reading documents.
 */
public record BoardView(
    UUID id,
    String title,
    Instant createdAt,
    Instant updatedAt,
    long revision,
    Integer pageCount) {}
