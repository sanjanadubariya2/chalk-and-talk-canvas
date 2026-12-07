package com.chalkandtalk.curriculum.internal;

import com.chalkandtalk.asset.api.AssetLookup;
import com.chalkandtalk.asset.api.AssetResponse;
import com.chalkandtalk.board.api.BoardLinking;
import com.chalkandtalk.board.api.BoardResponse;
import com.chalkandtalk.curriculum.internal.CurriculumStore.ResourceRow;
import com.chalkandtalk.curriculum.internal.CurriculumStore.UnitRow;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.Ids;
import com.chalkandtalk.shared.api.PageResponse;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Courses, units, lessons and lesson resources (API contract section 7). Every operation is
 * owner-only: a resource the caller does not own, or one under a soft-deleted course, is {@code
 * 404}. Request bodies are validated by the web layer; this class enforces ownership, ordering and
 * references to boards and assets.
 */
@Service
public class CurriculumService {

  private final CurriculumStore store;
  private final BoardLinking boards;
  private final AssetLookup assets;
  private final Clock clock;

  CurriculumService(CurriculumStore store, BoardLinking boards, AssetLookup assets, Clock clock) {
    this.store = store;
    this.boards = boards;
    this.assets = assets;
    this.clock = clock;
  }

  // ---- Courses ----

  @Transactional(readOnly = true)
  public PageResponse<CourseView> listCourses(UUID ownerId, int page, int size) {
    return new PageResponse<>(
        store.listCourses(ownerId, page, size), page, size, store.countCourses(ownerId));
  }

  @Transactional
  public CourseView createCourse(
      UUID ownerId, String title, String description, String subject, String gradeLevel) {
    UUID id = Ids.newId(clock);
    store.insertCourse(
        id, ownerId, title, description == null ? "" : description, subject, gradeLevel, now());
    return getCourse(ownerId, id);
  }

  @Transactional(readOnly = true)
  public CourseView getCourse(UUID ownerId, UUID courseId) {
    return store.findCourse(courseId, ownerId).orElseThrow(CurriculumService::courseNotFound);
  }

  @Transactional
  public CourseView updateCourse(UUID ownerId, UUID courseId, CourseChanges changes) {
    CourseView current = lockedCourse(ownerId, courseId);
    store.updateCourse(
        courseId,
        changes.title() != null ? changes.title() : current.title(),
        changes.description() != null ? changes.description() : current.description(),
        changes.subject() != null ? changes.subject().orElse(null) : current.subject(),
        changes.gradeLevel() != null ? changes.gradeLevel().orElse(null) : current.gradeLevel(),
        now());
    return getCourse(ownerId, courseId);
  }

  /** Soft-deletes the course. Its units and lessons become "not found" with it. */
  @Transactional
  public void deleteCourse(UUID ownerId, UUID courseId) {
    lockedCourse(ownerId, courseId);
    store.softDeleteCourse(courseId, now());
  }

  @Transactional(readOnly = true)
  public CourseOutlineView outline(UUID ownerId, UUID courseId) {
    CourseView course = getCourse(ownerId, courseId);
    return new CourseOutlineView(course, unitsWithLessons(store.listUnits(courseId)));
  }

  // ---- Units ----

  /** Appends a unit to the course. */
  @Transactional
  public UnitView createUnit(UUID ownerId, UUID courseId, String title) {
    lockedCourse(ownerId, courseId);
    UUID id = Ids.newId(clock);
    store.insertUnit(id, courseId, title, store.nextUnitPosition(courseId), now());
    return unit(ownerId, id);
  }

  @Transactional
  public UnitView renameUnit(UUID ownerId, UUID unitId, String title) {
    UnitRow unit = store.lockUnit(unitId, ownerId).orElseThrow(CurriculumService::unitNotFound);
    if (title != null) {
      store.renameUnit(unit.id(), title, now());
    }
    return unit(ownerId, unitId);
  }

  /** Deletes the unit with its lessons and resources; later units move up one position. */
  @Transactional
  public void deleteUnit(UUID ownerId, UUID unitId) {
    UnitRow unit = store.findUnit(unitId, ownerId).orElseThrow(CurriculumService::unitNotFound);
    lockedCourse(ownerId, unit.courseId());
    store.deleteUnit(unit);
  }

  /**
   * Puts the course's units in the given order.
   *
   * @param unitIds exactly the course's unit IDs, each once
   */
  @Transactional
  public List<UnitView> reorderUnits(UUID ownerId, UUID courseId, List<UUID> unitIds) {
    lockedCourse(ownerId, courseId);
    List<UUID> current = store.listUnits(courseId).stream().map(UnitRow::id).toList();
    requireSamePermutation("unitIds", current, unitIds, "the course's units");
    store.reorderUnits(courseId, unitIds, now());
    return unitsWithLessons(store.listUnits(courseId));
  }

  // ---- Lessons ----

  /** Appends a lesson to the unit. */
  @Transactional
  public LessonView createLesson(
      UUID ownerId,
      UUID unitId,
      String title,
      String objectives,
      String notes,
      Integer durationMinutes) {
    store.lockUnit(unitId, ownerId).orElseThrow(CurriculumService::unitNotFound);
    UUID id = Ids.newId(clock);
    store.insertLesson(
        id,
        unitId,
        title,
        objectives == null ? "" : objectives,
        notes == null ? "" : notes,
        durationMinutes,
        store.nextLessonPosition(unitId),
        now());
    return getLesson(ownerId, id);
  }

  @Transactional(readOnly = true)
  public LessonView getLesson(UUID ownerId, UUID lessonId) {
    LessonSummaryView summary =
        store.findLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    String[] texts = store.lessonTexts(lessonId);
    return new LessonView(summary, texts[0], texts[1], resources(ownerId, lessonId));
  }

  @Transactional
  public LessonView updateLesson(UUID ownerId, UUID lessonId, LessonChanges changes) {
    LessonSummaryView current =
        store.lockLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    String[] texts = store.lessonTexts(lessonId);
    store.updateLesson(
        lessonId,
        changes.title() != null ? changes.title() : current.title(),
        changes.objectives() != null ? changes.objectives() : texts[0],
        changes.notes() != null ? changes.notes() : texts[1],
        changes.durationMinutes() != null
            ? changes.durationMinutes().orElse(null)
            : current.durationMinutes(),
        now());
    return getLesson(ownerId, lessonId);
  }

  /** Deletes the lesson with its resources; later lessons move up one position. */
  @Transactional
  public void deleteLesson(UUID ownerId, UUID lessonId) {
    LessonSummaryView lesson =
        store.findLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    store.lockUnit(lesson.unitId(), ownerId).orElseThrow(CurriculumService::lessonNotFound);
    store.deleteLesson(lesson);
  }

  /**
   * Puts the unit's lessons in the given order.
   *
   * @param lessonIds exactly the unit's lesson IDs, each once
   */
  @Transactional
  public List<LessonSummaryView> reorderLessons(UUID ownerId, UUID unitId, List<UUID> lessonIds) {
    store.lockUnit(unitId, ownerId).orElseThrow(CurriculumService::unitNotFound);
    List<UUID> current =
        store.listLessons(List.of(unitId)).stream().map(LessonSummaryView::id).toList();
    requireSamePermutation("lessonIds", current, lessonIds, "the unit's lessons");
    store.reorderLessons(unitId, lessonIds, now());
    return store.listLessons(List.of(unitId));
  }

  /**
   * Creates a board titled like the lesson and links it, replacing any earlier link (the earlier
   * board itself is kept).
   */
  @Transactional
  public BoardResponse createLessonBoard(UUID ownerId, UUID lessonId) {
    LessonSummaryView lesson =
        store.lockLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    BoardResponse board = boards.create(ownerId, lesson.title());
    store.setLessonBoard(lessonId, board.id(), now());
    return board;
  }

  /**
   * Links the caller's board to the lesson, or unlinks it when {@code boardId} is {@code null}. A
   * board the caller does not own, or a deleted one, is {@code 404}.
   */
  @Transactional
  public LessonView linkLessonBoard(UUID ownerId, UUID lessonId, UUID boardId) {
    store.lockLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    if (boardId != null && !boards.lockIfOwned(ownerId, boardId)) {
      throw ApiException.notFound("Board not found.");
    }
    store.setLessonBoard(lessonId, boardId, now());
    return getLesson(ownerId, lessonId);
  }

  /** Called when a board is soft-deleted: lessons linked to it are unlinked. */
  @Transactional
  public void onBoardDeleted(UUID boardId) {
    store.unlinkBoard(boardId, now());
  }

  // ---- Lesson resources ----

  /** Appends a resource pointing at the caller's live asset; another user's asset is 404. */
  @Transactional
  public LessonView.Resource addResource(UUID ownerId, UUID lessonId, UUID assetId, String label) {
    store.lockLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    AssetResponse asset = assets.findOwned(ownerId, List.of(assetId)).get(assetId);
    if (asset == null) {
      throw ApiException.notFound("Asset not found.");
    }
    UUID id = Ids.newId(clock);
    int position = store.nextResourcePosition(lessonId);
    store.insertResource(id, lessonId, assetId, label, position, now());
    return new LessonView.Resource(id, assetId, label, position, asset);
  }

  @Transactional
  public void deleteResource(UUID ownerId, UUID lessonId, UUID resourceId) {
    store.lockLesson(lessonId, ownerId).orElseThrow(CurriculumService::lessonNotFound);
    ResourceRow resource =
        store
            .findResource(lessonId, resourceId)
            .orElseThrow(() -> ApiException.notFound("Lesson resource not found."));
    store.deleteResource(resource);
  }

  // ---- Helpers ----

  private UnitView unit(UUID ownerId, UUID unitId) {
    UnitRow row = store.findUnit(unitId, ownerId).orElseThrow(CurriculumService::unitNotFound);
    return unitsWithLessons(List.of(row)).getFirst();
  }

  private List<UnitView> unitsWithLessons(List<UnitRow> units) {
    Map<UUID, List<LessonSummaryView>> lessonsByUnit = new LinkedHashMap<>();
    for (UnitRow unit : units) {
      lessonsByUnit.put(unit.id(), new ArrayList<>());
    }
    for (LessonSummaryView lesson : store.listLessons(lessonsByUnit.keySet())) {
      lessonsByUnit.get(lesson.unitId()).add(lesson);
    }
    return units.stream()
        .map(unit ->
            new UnitView(
                unit.id(),
                unit.courseId(),
                unit.title(),
                unit.position(),
                List.copyOf(lessonsByUnit.get(unit.id()))))
        .toList();
  }

  /**
   * The lesson's resources whose assets are still live and owned by the caller. A resource whose
   * asset was deleted is left out (its row stays, so nothing is lost if that changes).
   */
  private List<LessonView.Resource> resources(UUID ownerId, UUID lessonId) {
    List<ResourceRow> rows = store.listResources(lessonId);
    Map<UUID, AssetResponse> found =
        assets.findOwned(ownerId, rows.stream().map(ResourceRow::assetId).distinct().toList());
    List<LessonView.Resource> resources = new ArrayList<>();
    for (ResourceRow row : rows) {
      AssetResponse asset = found.get(row.assetId());
      if (asset != null) {
        resources.add(
            new LessonView.Resource(row.id(), row.assetId(), row.label(), row.position(), asset));
      }
    }
    return resources;
  }

  private CourseView lockedCourse(UUID ownerId, UUID courseId) {
    if (!store.lockCourse(courseId, ownerId)) {
      throw courseNotFound();
    }
    return getCourse(ownerId, courseId);
  }

  private static void requireSamePermutation(
      String field, List<UUID> current, List<UUID> requested, String what) {
    Set<UUID> distinct = new HashSet<>(requested);
    if (requested.size() != current.size()
        || distinct.size() != requested.size()
        || !distinct.equals(new HashSet<>(current))) {
      String message = "must contain each of " + what + " exactly once";
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          field + " " + message + ".",
          Map.of(ProblemTypes.ERRORS, List.of(Map.of("field", field, "message", message))));
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static ApiException courseNotFound() {
    return ApiException.notFound("Course not found.");
  }

  private static ApiException unitNotFound() {
    return ApiException.notFound("Unit not found.");
  }

  private static ApiException lessonNotFound() {
    return ApiException.notFound("Lesson not found.");
  }
}
