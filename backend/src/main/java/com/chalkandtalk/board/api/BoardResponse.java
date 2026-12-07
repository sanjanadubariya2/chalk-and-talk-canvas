package com.chalkandtalk.board.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * The contract's {@code Board} type (API contract section 4): {@code BoardSummary} plus {@code
 * pageCount}. Public so that other modules returning a board (curriculum's {@code POST
 * /lessons/{id}/board}) produce exactly the same JSON.
 */
public record BoardResponse(
    UUID id,
    String title,
    Instant createdAt,
    Instant updatedAt,
    long revision,
    @Schema(nullable = true) String thumbnailUrl,
    int pageCount) {}
