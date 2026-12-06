package com.chalkandtalk.curriculum.web;

import com.chalkandtalk.curriculum.internal.CourseChanges;
import com.chalkandtalk.curriculum.internal.CourseView;
import com.chalkandtalk.curriculum.internal.CurriculumService;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CourseOutlineResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CourseResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CreateCourseRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CreateUnitRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.ReorderUnitsRequest;
import com.chalkandtalk.curriculum.web.CurriculumDtos.UnitResponse;
import com.chalkandtalk.curriculum.web.CurriculumDtos.UpdateCourseRequest;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.net.URI;
import java.util.List;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Course endpoints (API contract section 7). Owner-only: others get 404. */
@RestController
@RequestMapping("/api/v1/courses")
@Tag(name = "Curriculum")
class CourseController {

  private final CurriculumService curriculum;
  private final CurrentUser currentUser;

  CourseController(CurriculumService curriculum, CurrentUser currentUser) {
    this.curriculum = curriculum;
    this.currentUser = currentUser;
  }

  @GetMapping
  @Operation(summary = "List the caller's courses, newest updatedAt first")
  PageResponse<CourseResponse> list(
      @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
      @RequestParam(defaultValue = "" + PageResponse.DEFAULT_SIZE)
          @Min(1)
          @Max(PageResponse.MAX_SIZE)
          int size) {
    return curriculum.listCourses(currentUser.requireId(), page, size).map(CourseResponse::of);
  }

  @PostMapping
  @Operation(summary = "Create a course")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<CourseResponse> create(@Valid @RequestBody CreateCourseRequest body) {
    CourseView created =
        curriculum.createCourse(
            currentUser.requireId(),
            body.title(),
            body.description(),
            body.subject(),
            body.gradeLevel());
    return ResponseEntity.created(URI.create("/api/v1/courses/" + created.id()))
        .body(CourseResponse.of(created));
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get a course")
  CourseResponse get(@PathVariable UUID id) {
    return CourseResponse.of(curriculum.getCourse(currentUser.requireId(), id));
  }

  @PatchMapping("/{id}")
  @Operation(
      summary = "Update a course; absent fields are unchanged, null clears subject/gradeLevel")
  CourseResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateCourseRequest body) {
    return CourseResponse.of(
        curriculum.updateCourse(
            currentUser.requireId(),
            id,
            new CourseChanges(
                body.getTitle(),
                body.getDescription(),
                body.subjectChange(),
                body.gradeLevelChange())));
  }

  @DeleteMapping("/{id}")
  @Operation(summary = "Soft-delete a course; its units and lessons become not found")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    curriculum.deleteCourse(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/{id}/outline")
  @Operation(summary = "The course with its units and lesson summaries, in order")
  CourseOutlineResponse outline(@PathVariable UUID id) {
    return CourseOutlineResponse.of(curriculum.outline(currentUser.requireId(), id));
  }

  @PostMapping("/{id}/units")
  @Operation(summary = "Append a unit to the course")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<UnitResponse> createUnit(
      @PathVariable UUID id, @Valid @RequestBody CreateUnitRequest body) {
    return ResponseEntity.status(201)
        .body(UnitResponse.of(curriculum.createUnit(currentUser.requireId(), id, body.title())));
  }

  @PutMapping("/{id}/units/order")
  @Operation(
      summary = "Reorder the course's units",
      description =
          "unitIds must contain exactly the course's units, each once (400 otherwise). Returns the"
              + " units in their new order.")
  List<UnitResponse> reorderUnits(
      @PathVariable UUID id, @Valid @RequestBody ReorderUnitsRequest body) {
    return curriculum.reorderUnits(currentUser.requireId(), id, body.unitIds()).stream()
        .map(UnitResponse::of)
        .toList();
  }
}
