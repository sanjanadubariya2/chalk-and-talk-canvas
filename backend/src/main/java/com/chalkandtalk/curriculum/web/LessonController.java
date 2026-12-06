package com.chalkandtalk.curriculum.web;

import com.chalkandtalk.board.api.BoardResponse;
import com.chalkandtalk.curriculum.internal.CurriculumService;
import com.chalkandtalk.curriculum.internal.LessonChanges;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CreateResourceRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.LessonResourceResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.LessonResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.LinkBoardRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.UpdateLessonRequest;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Lesson, lesson-board and lesson-resource endpoints (API contract section 7). Owner-only. */
@RestController
@RequestMapping("/api/v1/lessons")
@Tag(name = "Curriculum")
class LessonController {

  private final CurriculumService curriculum;
  private final CurrentUser currentUser;

  LessonController(CurriculumService curriculum, CurrentUser currentUser) {
    this.curriculum = curriculum;
    this.currentUser = currentUser;
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get a lesson with its resources")
  LessonResponse get(@PathVariable UUID id) {
    return LessonResponse.of(curriculum.getLesson(currentUser.requireId(), id));
  }

  @PatchMapping("/{id}")
  @Operation(summary = "Update a lesson; absent fields are unchanged, null clears durationMinutes")
  LessonResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateLessonRequest body) {
    return LessonResponse.of(
        curriculum.updateLesson(
            currentUser.requireId(),
            id,
            new LessonChanges(
                body.getTitle(),
                body.getObjectives(),
                body.getNotes(),
                body.durationMinutesChange())));
  }

  @DeleteMapping("/{id}")
  @Operation(summary = "Delete a lesson with its resources; later lessons move up")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    curriculum.deleteLesson(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/{id}/board")
  @Operation(
      summary = "Create a board linked to the lesson",
      description =
          "The board is titled like the lesson. Any earlier link is replaced; the earlier board"
              + " is kept.")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<BoardResponse> createBoard(@PathVariable UUID id) {
    BoardResponse board = curriculum.createLessonBoard(currentUser.requireId(), id);
    return ResponseEntity.created(URI.create("/api/v1/boards/" + board.id())).body(board);
  }

  @PutMapping("/{id}/board")
  @Operation(
      summary = "Link or unlink an existing board",
      description = "boardId links the caller's board (404 if not theirs); null unlinks.")
  LessonResponse linkBoard(@PathVariable UUID id, @Valid @RequestBody LinkBoardRequest body) {
    if (!body.boardIdPresent()) {
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          "boardId must be present (null unlinks).",
          Map.of(
              ProblemTypes.ERRORS,
              List.of(Map.of("field", "boardId", "message", "must be present (null unlinks)"))));
    }
    return LessonResponse.of(
        curriculum.linkLessonBoard(currentUser.requireId(), id, body.getBoardId()));
  }

  @PostMapping("/{id}/resources")
  @Operation(
      summary = "Attach one of the caller's assets to the lesson",
      description = "An asset the caller does not own, or a deleted one, is 404.")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<LessonResourceResponse> addResource(
      @PathVariable UUID id, @Valid @RequestBody CreateResourceRequest body) {
    return ResponseEntity.status(201)
        .body(
            LessonResourceResponse.of(
                curriculum.addResource(currentUser.requireId(), id, body.assetId(), body.label())));
  }

  @DeleteMapping("/{id}/resources/{resourceId}")
  @Operation(summary = "Remove a resource from the lesson; the asset itself is kept")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> deleteResource(@PathVariable UUID id, @PathVariable UUID resourceId) {
    curriculum.deleteResource(currentUser.requireId(), id, resourceId);
    return ResponseEntity.noContent().build();
  }
}
