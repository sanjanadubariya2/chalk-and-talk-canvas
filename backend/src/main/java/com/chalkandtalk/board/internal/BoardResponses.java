package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.api.BoardResponse;

/** Maps {@link BoardView} to the contract's {@code Board} type. */
public final class BoardResponses {

  private BoardResponses() {}

  public static BoardResponse of(BoardView view) {
    return new BoardResponse(
        view.id(),
        view.title(),
        view.createdAt(),
        view.updatedAt(),
        view.revision(),
        thumbnailUrl(view),
        view.pageCount() == null ? 0 : view.pageCount());
  }

  /**
   * The owner-checked content URL of the board's thumbnail (API contract section 4 "Thumbnails"),
   * or {@code null}. Never put this in a shared-board response.
   */
  public static String thumbnailUrl(BoardView view) {
    return view.thumbnailAssetId() == null
        ? null
        : "/api/v1/assets/" + view.thumbnailAssetId() + "/content";
  }
}
