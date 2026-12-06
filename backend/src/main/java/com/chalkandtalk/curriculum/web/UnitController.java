package com.chalkandtalk.curriculum.web;

import com.chalkandtalk.curriculum.internal.CurriculumService;
import com.chalkandtalk.curriculum.internal.LessonView;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CreateLessonRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.LessonResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.LessonSummaryResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.ReorderLessonsRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.UnitResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.UpdateUnitRequest;
import com.chalkandtalk.identity.api.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Unit endpoints (API contract section 7). Owner-only: others get 404. */
@RestController
@RequestMapping("/api/v1/units")
@Tag(name = "Curriculum")
class UnitController {

  private final CurriculumService curriculum;
  private final CurrentUser currentUser;

  UnitController(CurriculumService curriculum, CurrentUser currentUser) {
    this.curriculum = curriculum;
    this.currentUser = currentUser;
  }

  @PatchMapping("/{id}")
  @Operation(summary = "Rename a unit")
  UnitResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateUnitRequest body) {
    return UnitResponse.of(curriculum.renameUnit(currentUser.requireId(), id, body.title()));
  }

  @DeleteMapping("/{id}")
  @Operation(summary = "Delete a unit with its lessons; later units move up")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    curriculum.deleteUnit(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/{id}/lessons")
  @Operation(summary = "Append a lesson to the unit")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<LessonResponse> createLesson(
      @PathVariable UUID id, @Valid @RequestBody CreateLessonRequest body) {
    LessonView created =
        curriculum.createLesson(
            currentUser.requireId(),
            id,
            body.title(),
            body.objectives(),
            body.notes(),
            body.durationMinutes());
    return ResponseEntity.created(URI.create("/api/v1/lessons/" + created.summary().id()))
        .body(LessonResponse.of(created));
  }

  @PutMapping("/{id}/lessons/order")
  @Operation(
      summary = "Reorder the unit's lessons",
      description =
          "lessonIds must contain exactly the unit's lessons, each once (400 otherwise). Returns"
              + " the lesson summaries in their new order.")
  List<LessonSummaryResponse> reorderLessons(
      @PathVariable UUID id, @Valid @RequestBody ReorderLessonsRequest body) {
    return curriculum.reorderLessons(currentUser.requireId(), id, body.lessonIds()).stream()
        .map(LessonSummaryResponse::of)
        .toList();
  }
}
