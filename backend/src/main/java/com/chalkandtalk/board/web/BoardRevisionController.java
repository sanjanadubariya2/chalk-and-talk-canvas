package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.BoardService;
import com.chalkandtalk.board.internal.SavedRevision;
import com.chalkandtalk.board.web.BoardDtos.RestoreRevisionResponse;
import com.chalkandtalk.board.web.BoardDtos.RevisionSummaryResponse;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Document revisions (API contract section 4, phase 2). Snapshots are taken by saves at most every
 * 5 minutes per board, and the newest 50 are kept. Owner-only: others get 404.
 */
@RestController
@RequestMapping("/api/v1/boards/{id}/revisions")
@Tag(name = "Boards")
class BoardRevisionController {

  private final BoardService boards;
  private final CurrentUser currentUser;

  BoardRevisionController(BoardService boards, CurrentUser currentUser) {
    this.boards = boards;
    this.currentUser = currentUser;
  }

  @GetMapping
  @Operation(summary = "List the board's revision snapshots, newest first")
  PageResponse<RevisionSummaryResponse> list(
      @PathVariable UUID id,
      @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
      @RequestParam(defaultValue = "" + PageResponse.DEFAULT_SIZE)
          @Min(1)
          @Max(PageResponse.MAX_SIZE)
          int size) {
    return boards
        .listRevisions(currentUser.requireId(), id, page, size)
        .map(r -> new RevisionSummaryResponse(r.revision(), r.createdAt()));
  }

  @GetMapping(value = "/{rev}", produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(summary = "Get the CanvasDocument of a snapshotted revision")
  @ApiResponse(
      responseCode = "200",
      description = "CanvasDocument v1",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(type = "object", description = "CanvasDocument v1")))
  ResponseEntity<String> get(@PathVariable UUID id, @PathVariable @Min(1) long rev) {
    return ResponseEntity.ok()
        .contentType(MediaType.APPLICATION_JSON)
        .body(boards.getRevision(currentUser.requireId(), id, rev));
  }

  @PostMapping("/{rev}/restore")
  @Operation(
      summary = "Restore a snapshotted revision",
      description =
          "Saves the snapshot as a new current revision (returned, also as the ETag). The"
              + " document it replaces is snapshotted first.")
  ResponseEntity<RestoreRevisionResponse> restore(
      @PathVariable UUID id, @PathVariable @Min(1) long rev) {
    SavedRevision saved = boards.restoreRevision(currentUser.requireId(), id, rev);
    return ResponseEntity.ok()
        .eTag("\"" + saved.revision() + "\"")
        .body(new RestoreRevisionResponse(saved.revision()));
  }
}
