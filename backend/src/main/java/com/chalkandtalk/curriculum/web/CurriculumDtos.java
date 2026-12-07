package com.chalkandtalk.curriculum.web;

import com.chalkandtalk.asset.api.AssetResponse;
import com.chalkandtalk.curriculum.internal.CourseOutlineView;
import com.chalkandtalk.curriculum.internal.CourseView;
import com.chalkandtalk.curriculum.internal.CurriculumSearch;
import com.chalkandtalk.curriculum.internal.LessonSummaryView;
import com.chalkandtalk.curriculum.internal.LessonView;
import com.chalkandtalk.curriculum.internal.UnitView;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Request and response bodies of the curriculum endpoints (API contract section 7).
 *
 * <p>Titles and labels are trimmed and must be 1 to 200 characters. In a {@code PATCH}, an absent
 * or {@code null} field is left unchanged, except for the nullable fields ({@code subject}, {@code
 * gradeLevel}, {@code durationMinutes}), where an explicit {@code null} clears the value. A blank
 * {@code subject} or {@code gradeLevel} is stored as {@code null}.
 */
final class CurriculumDtos {

  /** Upper bound on free-text fields (description, objectives, notes). */
  static final int MAX_TEXT = 10_000;

  /** Upper bound on the IDs in a reorder request. */
  static final int MAX_REORDER = 1_000;

  private static final String NOT_BLANK = "(?s).*\\S.*";

  private CurriculumDtos() {}

  static String trim(String value) {
    return value == null ? null : value.strip();
  }

  /** Trims; a blank value becomes {@code null}. */
  static String trimToNull(String value) {
    String trimmed = trim(value);
    return trimmed == null || trimmed.isEmpty() ? null : trimmed;
  }

  // ---- Courses ----

  record CreateCourseRequest(
      @NotBlank @Size(max = 200) String title,
      @Size(max = MAX_TEXT) String description,
      @Size(max = 100) String subject,
      @Size(max = 50) String gradeLevel) {
    CreateCourseRequest {
      title = trim(title);
      subject = trimToNull(subject);
      gradeLevel = trimToNull(gradeLevel);
    }
  }

  /**
   * {@code PATCH /courses/{id}}. A class rather than a record so that an absent field (unchanged)
   * can be told apart from an explicit {@code null} (clears {@code subject} or {@code gradeLevel}).
   */
  static final class UpdateCourseRequest {

    @Size(min = 1, max = 200)
    @Pattern(regexp = NOT_BLANK, message = "must not be blank")
    private String title;

    @Size(max = MAX_TEXT)
    private String description;

    @Schema(nullable = true)
    @Size(max = 100)
    private String subject;

    @Schema(nullable = true)
    @Size(max = 50)
    private String gradeLevel;

    private boolean subjectPresent;
    private boolean gradeLevelPresent;

    public String getTitle() {
      return title;
    }

    public void setTitle(String title) {
      this.title = trim(title);
    }

    public String getDescription() {
      return description;
    }

    public void setDescription(String description) {
      this.description = description;
    }

    public String getSubject() {
      return subject;
    }

    public void setSubject(String subject) {
      this.subject = trimToNull(subject);
      this.subjectPresent = true;
    }

    public String getGradeLevel() {
      return gradeLevel;
    }

    public void setGradeLevel(String gradeLevel) {
      this.gradeLevel = trimToNull(gradeLevel);
      this.gradeLevelPresent = true;
    }

    /** {@code null} if absent; otherwise the new value, empty to clear. */
    Optional<String> subjectChange() {
      return subjectPresent ? Optional.ofNullable(subject) : null;
    }

    /** {@code null} if absent; otherwise the new value, empty to clear. */
    Optional<String> gradeLevelChange() {
      return gradeLevelPresent ? Optional.ofNullable(gradeLevel) : null;
    }
  }

  /** The {@code Course} type. */
  record CourseResponse(
      UUID id,
      String title,
      String description,
      @Schema(nullable = true) String subject,
      @Schema(nullable = true) String gradeLevel,
      int unitCount,
      Instant createdAt,
      Instant updatedAt) {

    static CourseResponse of(CourseView view) {
      return new CourseResponse(
          view.id(),
          view.title(),
          view.description(),
          view.subject(),
          view.gradeLevel(),
          view.unitCount(),
          view.createdAt(),
          view.updatedAt());
    }
  }

  /** {@code GET /courses/{id}/outline}: the {@code Course} fields plus its units in order. */
  record CourseOutlineResponse(
      UUID id,
      String title,
      String description,
      @Schema(nullable = true) String subject,
      @Schema(nullable = true) String gradeLevel,
      int unitCount,
      Instant createdAt,
      Instant updatedAt,
      List<UnitResponse> units) {

    static CourseOutlineResponse of(CourseOutlineView view) {
      CourseView course = view.course();
      return new CourseOutlineResponse(
          course.id(),
          course.title(),
          course.description(),
          course.subject(),
          course.gradeLevel(),
          course.unitCount(),
          course.createdAt(),
          course.updatedAt(),
          view.units().stream().map(UnitResponse::of).toList());
    }
  }

  // ---- Units ----

  record CreateUnitRequest(@NotBlank @Size(max = 200) String title) {
    CreateUnitRequest {
      title = trim(title);
    }
  }

  record UpdateUnitRequest(
      @Size(min = 1, max = 200) @Pattern(regexp = NOT_BLANK, message = "must not be blank")
          String title) {
    UpdateUnitRequest {
      title = trim(title);
    }
  }

  record ReorderUnitsRequest(@NotNull @Size(max = MAX_REORDER) List<@NotNull UUID> unitIds) {}

  /** The {@code Unit} type. */
  record UnitResponse(
      UUID id, UUID courseId, String title, int position, List<LessonSummaryResponse> lessons) {

    static UnitResponse of(UnitView view) {
      return new UnitResponse(
          view.id(),
          view.courseId(),
          view.title(),
          view.position(),
          view.lessons().stream().map(LessonSummaryResponse::of).toList());
    }
  }

  // ---- Lessons ----

  record CreateLessonRequest(
      @NotBlank @Size(max = 200) String title,
      @Size(max = MAX_TEXT) String objectives,
      @Size(max = MAX_TEXT) String notes,
      @Positive Integer durationMinutes) {
    CreateLessonRequest {
      title = trim(title);
    }
  }

  /**
   * {@code PATCH /lessons/{id}}. A class rather than a record so that an absent field (unchanged)
   * can be told apart from an explicit {@code null} (clears {@code durationMinutes}).
   */
  static final class UpdateLessonRequest {

    @Size(min = 1, max = 200)
    @Pattern(regexp = NOT_BLANK, message = "must not be blank")
    private String title;

    @Size(max = MAX_TEXT)
    private String objectives;

    @Size(max = MAX_TEXT)
    private String notes;

    @Schema(nullable = true)
    @Positive
    private Integer durationMinutes;

    private boolean durationMinutesPresent;

    public String getTitle() {
      return title;
    }

    public void setTitle(String title) {
      this.title = trim(title);
    }

    public String getObjectives() {
      return objectives;
    }

    public void setObjectives(String objectives) {
      this.objectives = objectives;
    }

    public String getNotes() {
      return notes;
    }

    public void setNotes(String notes) {
      this.notes = notes;
    }

    public Integer getDurationMinutes() {
      return durationMinutes;
    }

    public void setDurationMinutes(Integer durationMinutes) {
      this.durationMinutes = durationMinutes;
      this.durationMinutesPresent = true;
    }

    /** {@code null} if absent; otherwise the new value, empty to clear. */
    Optional<Integer> durationMinutesChange() {
      return durationMinutesPresent ? Optional.ofNullable(durationMinutes) : null;
    }
  }

  record ReorderLessonsRequest(@NotNull @Size(max = MAX_REORDER) List<@NotNull UUID> lessonIds) {}

  /**
   * {@code PUT /lessons/{id}/board}. {@code boardId} must be present: a board ID links that board,
   * {@code null} unlinks. A class rather than a record so that an absent field can be rejected.
   */
  static final class LinkBoardRequest {

    @Schema(nullable = true, requiredMode = Schema.RequiredMode.REQUIRED)
    private UUID boardId;

    private boolean boardIdPresent;

    public UUID getBoardId() {
      return boardId;
    }

    public void setBoardId(UUID boardId) {
      this.boardId = boardId;
      this.boardIdPresent = true;
    }

    boolean boardIdPresent() {
      return boardIdPresent;
    }
  }

  /** The {@code LessonSummary} type. */
  record LessonSummaryResponse(
      UUID id,
      String title,
      int position,
      @Schema(nullable = true) UUID boardId,
      @Schema(nullable = true) Integer durationMinutes) {

    static LessonSummaryResponse of(LessonSummaryView view) {
      return new LessonSummaryResponse(
          view.id(), view.title(), view.position(), view.boardId(), view.durationMinutes());
    }
  }

  /** The {@code Lesson} type: {@code LessonSummary} plus details and resources. */
  record LessonResponse(
      UUID id,
      String title,
      int position,
      @Schema(nullable = true) UUID boardId,
      @Schema(nullable = true) Integer durationMinutes,
      UUID unitId,
      String objectives,
      String notes,
      List<LessonResourceResponse> resources) {

    static LessonResponse of(LessonView view) {
      LessonSummaryView summary = view.summary();
      return new LessonResponse(
          summary.id(),
          summary.title(),
          summary.position(),
          summary.boardId(),
          summary.durationMinutes(),
          summary.unitId(),
          view.objectives(),
          view.notes(),
          view.resources().stream().map(LessonResourceResponse::of).toList());
    }
  }

  // ---- Lesson resources ----

  record CreateResourceRequest(@NotNull UUID assetId, @NotBlank @Size(max = 200) String label) {
    CreateResourceRequest {
      label = trim(label);
    }
  }

  /** The {@code LessonResource} type. */
  record LessonResourceResponse(
      UUID id, UUID assetId, String label, int position, AssetResponse asset) {

    static LessonResourceResponse of(LessonView.Resource resource) {
      return new LessonResourceResponse(
          resource.id(),
          resource.assetId(),
          resource.label(),
          resource.position(),
          resource.asset());
    }
  }

  /** {@code CurriculumSearchHit} (section 7, "Curriculum search", CR-A5-12). */
  record CurriculumSearchHitResponse(
      @Schema(allowableValues = {"course", "unit", "lesson", "resource"}) String kind,
      UUID id,
      String title,
      CurriculumSearchMatch match,
      CurriculumSearchRef course,
      @Schema(nullable = true) CurriculumSearchRef unit,
      @Schema(nullable = true) CurriculumSearchLessonRef lesson,
      @Schema(nullable = true, description = "Resource hits only") UUID assetId) {

    static CurriculumSearchHitResponse of(CurriculumSearch.Hit hit) {
      return new CurriculumSearchHitResponse(
          hit.kind(),
          hit.id(),
          hit.title(),
          new CurriculumSearchMatch(hit.field(), hit.excerpt()),
          new CurriculumSearchRef(hit.course().id(), hit.course().title()),
          hit.unit() == null ? null : new CurriculumSearchRef(hit.unit().id(), hit.unit().title()),
          hit.lesson() == null
              ? null
              : new CurriculumSearchLessonRef(
                  hit.lesson().id(), hit.lesson().title(), hit.lesson().boardId()),
          hit.assetId());
    }
  }

  /** Where a search hit matched. {@code excerpt} is plain text: render it as text only. */
  record CurriculumSearchMatch(
      @Schema(allowableValues = {"title", "description", "objectives", "notes", "label"})
          String field,
      @Schema(maxLength = CurriculumSearch.MAX_EXCERPT_LENGTH) String excerpt) {}

  /** A course or unit in a search hit. */
  record CurriculumSearchRef(UUID id, String title) {}

  /** A lesson in a search hit, with its linked board. */
  record CurriculumSearchLessonRef(UUID id, String title, @Schema(nullable = true) UUID boardId) {}
}
