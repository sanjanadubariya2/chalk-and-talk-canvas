package com.chalkandtalk.board.api;

import java.util.Optional;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * Read access to a board's current canvas document for other modules, for example {@code ai} (AI
 * contract section 15 Q3). Ownership is enforced: a board the caller does not own, or a
 * soft-deleted board, is reported as absent.
 */
public interface BoardDocumentQuery {

  /** The current document, its revision and the board's title (the AI context, A3-T7). */
  record CurrentDocument(JsonNode content, long revision, String title) {}

  /**
   * @return the owner's current document, or empty if the board does not exist, is deleted or
   *     belongs to someone else
   */
  Optional<CurrentDocument> findCurrent(UUID boardId, UUID ownerId);
}
