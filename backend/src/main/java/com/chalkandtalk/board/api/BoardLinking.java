package com.chalkandtalk.board.api;

import java.util.UUID;

/**
 * Lets another module create boards for a user and refer to them, for example a lesson's linked
 * board (API contract section 7). Ownership is enforced: a board the caller does not own, or a
 * soft-deleted board, is never returned or accepted.
 */
public interface BoardLinking {

  /**
   * Creates a board exactly as {@code POST /boards} does (one empty page, revision 1). Runs in the
   * caller's transaction, so it is rolled back with it.
   */
  BoardResponse create(UUID ownerId, String title);

  /**
   * Whether {@code ownerId} owns the live board {@code boardId}. If so, the board row is locked
   * {@code FOR SHARE} until the caller's transaction ends, so it cannot be soft-deleted before a
   * reference to it commits (deletion publishes {@link BoardDeleted}, which removes references).
   */
  boolean lockIfOwned(UUID ownerId, UUID boardId);
}
