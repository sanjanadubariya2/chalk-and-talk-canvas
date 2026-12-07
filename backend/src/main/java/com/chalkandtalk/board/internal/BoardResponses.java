package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.api.BoardResponse;

/** Maps {@link BoardView} to the contract's {@code Board} type. */
public final class BoardResponses {

  private BoardResponses() {}

  public static BoardResponse of(BoardView view) {
    // Thumbnails arrive with A3-T8; until then the contract value is null.
    return new BoardResponse(
        view.id(),
        view.title(),
        view.createdAt(),
        view.updatedAt(),
        view.revision(),
        null,
        view.pageCount() == null ? 0 : view.pageCount());
  }
}
