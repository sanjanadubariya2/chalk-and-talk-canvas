package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.BoardResponses;
import com.chalkandtalk.board.internal.BoardView;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** Request and response bodies of the board endpoints (API contract section 4). */
final class BoardDtos {

  private BoardDtos() {}

  /** {@code POST /boards}. The title is trimmed. */
  record CreateBoardRequest(@NotBlank @Size(max = 200) String title) {
    CreateBoardRequest {
      title = title == null ? null : title.trim();
    }
  }

  /** {@code PATCH /boards/{id}}. A {@code null} title leaves the title unchanged. */
  record UpdateBoardRequest(
      @Size(min = 1, max = 200) @Pattern(regexp = "(?s).*\\S.*", message = "must not be blank")
          String title) {
    UpdateBoardRequest {
      title = title == null ? null : title.trim();
    }
  }

  /** The {@code BoardSummary} type. */
  record BoardSummaryResponse(
      UUID id,
      String title,
      Instant createdAt,
      Instant updatedAt,
      long revision,
      @Schema(nullable = true) String thumbnailUrl) {

    static BoardSummaryResponse of(BoardView view) {
      return new BoardSummaryResponse(
          view.id(),
          view.title(),
          view.createdAt(),
          view.updatedAt(),
          view.revision(),
          BoardResponses.thumbnailUrl(view));
    }
  }

  /** {@code POST /boards/{id}/duplicate}. A {@code null} title means "Copy of &lt;title&gt;". */
  record DuplicateBoardRequest(
      @Size(min = 1, max = 200) @Pattern(regexp = "(?s).*\\S.*", message = "must not be blank")
          String title) {
    DuplicateBoardRequest {
      title = title == null ? null : title.trim();
    }
  }

  /** An entry of {@code GET /boards/{id}/revisions}. */
  record RevisionSummaryResponse(long revision, Instant createdAt) {}

  /** Response of {@code POST /boards/{id}/revisions/{rev}/restore}. */
  record RestoreRevisionResponse(long revision) {}

  /** Response of {@code PUT /boards/{id}/document}. */
  record SaveDocumentResponse(long revision, Instant updatedAt) {}
}
