package com.chalkandtalk.board.web;

import com.chalkandtalk.board.api.BoardResponse;
import com.chalkandtalk.board.internal.BoardResponses;
import com.chalkandtalk.board.internal.BoardService;
import com.chalkandtalk.board.internal.BoardView;
import com.chalkandtalk.board.web.BoardDtos.BoardSummaryResponse;
import com.chalkandtalk.board.web.BoardDtos.CreateBoardRequest;
import com.chalkandtalk.board.web.BoardDtos.DuplicateBoardRequest;
import com.chalkandtalk.board.web.BoardDtos.UpdateBoardRequest;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Board metadata endpoints (API contract section 4). Owner-only: others get 404. */
@RestController
@RequestMapping("/api/v1/boards")
@Tag(name = "Boards")
class BoardController {

  private final BoardService boards;
  private final CurrentUser currentUser;

  BoardController(BoardService boards, CurrentUser currentUser) {
    this.boards = boards;
    this.currentUser = currentUser;
  }

  @GetMapping
  @Operation(summary = "List the caller's boards, newest updatedAt first")
  PageResponse<BoardSummaryResponse> list(
      @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
      @RequestParam(defaultValue = "" + PageResponse.DEFAULT_SIZE)
          @Min(1)
          @Max(PageResponse.MAX_SIZE)
          int size,
      @RequestParam(required = false) @Size(max = 200) String q) {
    return boards.list(currentUser.requireId(), q, page, size).map(BoardSummaryResponse::of);
  }

  @PostMapping
  @Operation(summary = "Create a board with an initial one-page document (revision 1)")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<BoardResponse> create(@Valid @RequestBody CreateBoardRequest body) {
    BoardView created = boards.create(currentUser.requireId(), body.title());
    return ResponseEntity.created(URI.create("/api/v1/boards/" + created.id()))
        .body(BoardResponses.of(created));
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get a board")
  BoardResponse get(@PathVariable UUID id) {
    return BoardResponses.of(boards.get(currentUser.requireId(), id));
  }

  @PatchMapping("/{id}")
  @Operation(summary = "Update board metadata")
  BoardResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateBoardRequest body) {
    UUID ownerId = currentUser.requireId();
    BoardView view =
        body.title() == null ? boards.get(ownerId, id) : boards.rename(ownerId, id, body.title());
    return BoardResponses.of(view);
  }

  @PostMapping("/{id}/duplicate")
  @Operation(
      summary = "Duplicate a board",
      description =
          "Copies the current document into a new board at revision 1. Referenced assets get new"
              + " asset rows that share the stored bytes. The title defaults to \"Copy of"
              + " <title>\".")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<BoardResponse> duplicate(
      @PathVariable UUID id, @Valid @RequestBody(required = false) DuplicateBoardRequest body) {
    BoardView copy =
        boards.duplicate(currentUser.requireId(), id, body == null ? null : body.title());
    return ResponseEntity.created(URI.create("/api/v1/boards/" + copy.id()))
        .body(BoardResponses.of(copy));
  }

  @DeleteMapping("/{id}")
  @Operation(summary = "Soft-delete a board (publishes BoardDeleted)")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    boards.delete(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }
}
