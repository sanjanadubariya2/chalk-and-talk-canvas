package com.chalkandtalk.board.internal;

import java.time.Instant;
import java.util.UUID;

/**
 * Read model of a board: metadata plus the current document revision. {@code pageCount} is only
 * loaded for single-board reads; list queries leave it {@code null} to avoid reading documents.
 * {@code thumbnailAssetId} is the board's thumbnail image asset (A3-T8), or {@code null}.
 */
public record BoardView(
    UUID id,
    String title,
    Instant createdAt,
    Instant updatedAt,
    long revision,
    Integer pageCount,
    UUID thumbnailAssetId) {

  /** This view without its thumbnail (the asset was deleted). */
  BoardView withoutThumbnail() {
    return new BoardView(id, title, createdAt, updatedAt, revision, pageCount, null);
  }
}
