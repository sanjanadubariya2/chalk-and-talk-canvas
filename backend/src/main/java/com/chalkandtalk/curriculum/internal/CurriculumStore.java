package com.chalkandtalk.curriculum.internal;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SQL for courses, units, lessons and lesson resources (database design section 3.4).
 *
 * <p>Every lookup by ID is scoped to the owner through the course and excludes soft-deleted
 * courses, so units, lessons and resources of a deleted course are "not found" everywhere. Locks
 * are taken top-down on the row whose children change: the course for its units, the unit for its
 * lessons and the lesson for its resources. That serialises position assignment, and the deferred
 * unique constraints check the final positions at commit.
 */
@Repository
class CurriculumStore {

  /** A unit row without its lessons. */
  record UnitRow(UUID id, UUID courseId, String title, int position) {}

  /** A lesson resource row. */
  record ResourceRow(UUID id, UUID lessonId, UUID assetId, String label, int position) {}

  private static final String COURSE_COLUMNS =
      """
      c.id, c.title, c.description, c.subject, c.grade_level, c.created_at, c.updated_at,
      (SELECT count(*) FROM course_unit u WHERE u.course_id = c.id) AS unit_count
      """;

  private static final RowMapper<CourseView> COURSE =
      (rs, row) ->
          new CourseView(
              rs.getObject("id", UUID.class),
              rs.getString("title"),
              rs.getString("description"),
              rs.getString("subject"),
              rs.getString("grade_level"),
              rs.getInt("unit_count"),
              instant(rs, "created_at"),
              instant(rs, "updated_at"));

  private static final RowMapper<UnitRow> UNIT =
      (rs, row) ->
          new UnitRow(
              rs.getObject("id", UUID.class),
              rs.getObject("course_id", UUID.class),
              rs.getString("title"),
              rs.getInt("position"));

  private static final String LESSON_SUMMARY_COLUMNS =
      "l.id, l.unit_id, l.title, l.position, l.board_id, l.duration_minutes";

  private static final RowMapper<LessonSummaryView> LESSON_SUMMARY =
      (rs, row) ->
          new LessonSummaryView(
              rs.getObject("id", UUID.class),
              rs.getObject("unit_id", UUID.class),
              rs.getString("title"),
              rs.getInt("position"),
              rs.getObject("board_id", UUID.class),
              rs.getObject("duration_minutes", Integer.class));

  private static final RowMapper<ResourceRow> RESOURCE =
      (rs, row) ->
          new ResourceRow(
              rs.getObject("id", UUID.class),
              rs.getObject("lesson_id", UUID.class),
              rs.getObject("asset_id", UUID.class),
              rs.getString("label"),
              rs.getInt("position"));

  /** Joins a unit {@code u} to its live course owned by {@code :ownerId}. */
  private static final String OWNED_UNIT =
      " FROM course_unit u JOIN course c ON c.id = u.course_id"
          + " WHERE u.id = :unitId AND c.owner_id = :ownerId AND c.deleted_at IS NULL";

  /** Joins a lesson {@code l} to its unit and live course owned by {@code :ownerId}. */
  private static final String OWNED_LESSON =
      " FROM lesson l JOIN course_unit u ON u.id = l.unit_id JOIN course c ON c.id = u.course_id"
          + " WHERE l.id = :lessonId AND c.owner_id = :ownerId AND c.deleted_at IS NULL";

  private final JdbcClient jdbc;

  CurriculumStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  // ---- Courses ----

  void insertCourse(
      UUID id,
      UUID ownerId,
      String title,
      String description,
      String subject,
      String gradeLevel,
      Instant now) {
    jdbc.sql(
            """
            INSERT INTO course (id, owner_id, title, description, subject, grade_level,
                                created_at, updated_at)
            VALUES (:id, :ownerId, :title, :description, :subject, :gradeLevel, :now, :now)
            """)
        .param("id", id)
        .param("ownerId", ownerId)
        .param("title", title)
        .param("description", description)
        .param("subject", subject)
        .param("gradeLevel", gradeLevel)
        .param("now", utc(now))
        .update();
  }

  Optional<CourseView> findCourse(UUID courseId, UUID ownerId) {
    return jdbc.sql(
            "SELECT "
                + COURSE_COLUMNS
                + " FROM course c"
                + " WHERE c.id = :courseId AND c.owner_id = :ownerId AND c.deleted_at IS NULL")
        .param("courseId", courseId)
        .param("ownerId", ownerId)
        .query(COURSE)
        .optional();
  }

  /** Locks the owner's live course; {@code false} if there is none. */
  boolean lockCourse(UUID courseId, UUID ownerId) {
    return jdbc.sql(
            """
            SELECT id FROM course
             WHERE id = :courseId AND owner_id = :ownerId AND deleted_at IS NULL
               FOR UPDATE
            """)
        .param("courseId", courseId)
        .param("ownerId", ownerId)
        .query(UUID.class)
        .optional()
        .isPresent();
  }

  /** One page of the owner's courses, newest {@code updatedAt} first. */
  List<CourseView> listCourses(UUID ownerId, int page, int size) {
    return jdbc.sql(
            "SELECT "
                + COURSE_COLUMNS
                + " FROM course c WHERE c.owner_id = :ownerId AND c.deleted_at IS NULL"
                + " ORDER BY c.updated_at DESC, c.id DESC LIMIT :size OFFSET :offset")
        .param("ownerId", ownerId)
        .param("size", size)
        .param("offset", (long) page * size)
        .query(COURSE)
        .list();
  }

  long countCourses(UUID ownerId) {
    return jdbc.sql("SELECT count(*) FROM course WHERE owner_id = :ownerId AND deleted_at IS NULL")
        .param("ownerId", ownerId)
        .query(Long.class)
        .single();
  }

  void updateCourse(
      UUID courseId,
      String title,
      String description,
      String subject,
      String gradeLevel,
      Instant now) {
    jdbc.sql(
            """
            UPDATE course
               SET title = :title, description = :description, subject = :subject,
                   grade_level = :gradeLevel, updated_at = :now, version = version + 1
             WHERE id = :courseId
            """)
        .param("courseId", courseId)
        .param("title", title)
        .param("description", description)
        .param("subject", subject)
        .param("gradeLevel", gradeLevel)
        .param("now", utc(now))
        .update();
  }

  void softDeleteCourse(UUID courseId, Instant now) {
    jdbc.sql(
            """
            UPDATE course SET deleted_at = :now, updated_at = :now, version = version + 1
             WHERE id = :courseId
            """)
        .param("courseId", courseId)
        .param("now", utc(now))
        .update();
  }

  // ---- Units ----

  Optional<UnitRow> findUnit(UUID unitId, UUID ownerId) {
    return jdbc.sql("SELECT u.id, u.course_id, u.title, u.position" + OWNED_UNIT)
        .param("unitId", unitId)
        .param("ownerId", ownerId)
        .query(UNIT)
        .optional();
  }

  /** {@link #findUnit} with the unit row locked until the transaction ends. */
  Optional<UnitRow> lockUnit(UUID unitId, UUID ownerId) {
    return jdbc.sql(
            "SELECT u.id, u.course_id, u.title, u.position" + OWNED_UNIT + " FOR UPDATE OF u")
        .param("unitId", unitId)
        .param("ownerId", ownerId)
        .query(UNIT)
        .optional();
  }

  List<UnitRow> listUnits(UUID courseId) {
    return jdbc.sql(
            """
            SELECT id, course_id, title, position FROM course_unit
             WHERE course_id = :courseId ORDER BY position
            """)
        .param("courseId", courseId)
        .query(UNIT)
        .list();
  }

  int nextUnitPosition(UUID courseId) {
    return jdbc.sql(
            "SELECT coalesce(max(position) + 1, 0) FROM course_unit WHERE course_id = :courseId")
        .param("courseId", courseId)
        .query(Integer.class)
        .single();
  }

  void insertUnit(UUID id, UUID courseId, String title, int position, Instant now) {
    jdbc.sql(
            """
            INSERT INTO course_unit (id, course_id, title, position, created_at, updated_at)
            VALUES (:id, :courseId, :title, :position, :now, :now)
            """)
        .param("id", id)
        .param("courseId", courseId)
        .param("title", title)
        .param("position", position)
        .param("now", utc(now))
        .update();
  }

  void renameUnit(UUID unitId, String title, Instant now) {
    jdbc.sql(
            """
            UPDATE course_unit SET title = :title, updated_at = :now, version = version + 1
             WHERE id = :unitId
            """)
        .param("unitId", unitId)
        .param("title", title)
        .param("now", utc(now))
        .update();
  }

  /** Deletes the unit (its lessons and their resources cascade) and closes the gap it leaves. */
  void deleteUnit(UnitRow unit) {
    jdbc.sql("DELETE FROM course_unit WHERE id = :unitId").param("unitId", unit.id()).update();
    jdbc.sql(
            """
            UPDATE course_unit SET position = position - 1
             WHERE course_id = :courseId AND position > :position
            """)
        .param("courseId", unit.courseId())
        .param("position", unit.position())
        .update();
  }

  /** Sets each unit's position to its index in {@code orderedIds}. */
  void reorderUnits(UUID courseId, List<UUID> orderedIds, Instant now) {
    for (int i = 0; i < orderedIds.size(); i++) {
      jdbc.sql(
              """
              UPDATE course_unit SET position = :position, updated_at = :now, version = version + 1
               WHERE id = :unitId AND course_id = :courseId AND position <> :position
              """)
          .param("position", i)
          .param("now", utc(now))
          .param("unitId", orderedIds.get(i))
          .param("courseId", courseId)
          .update();
    }
  }

  // ---- Lessons ----

  Optional<LessonSummaryView> findLesson(UUID lessonId, UUID ownerId) {
    return jdbc.sql("SELECT " + LESSON_SUMMARY_COLUMNS + OWNED_LESSON)
        .param("lessonId", lessonId)
        .param("ownerId", ownerId)
        .query(LESSON_SUMMARY)
        .optional();
  }

  /** {@link #findLesson} with the lesson row locked until the transaction ends. */
  Optional<LessonSummaryView> lockLesson(UUID lessonId, UUID ownerId) {
    return jdbc.sql("SELECT " + LESSON_SUMMARY_COLUMNS + OWNED_LESSON + " FOR UPDATE OF l")
        .param("lessonId", lessonId)
        .param("ownerId", ownerId)
        .query(LESSON_SUMMARY)
        .optional();
  }

  /** {@code [objectives, notes]} of a lesson. */
  String[] lessonTexts(UUID lessonId) {
    return jdbc.sql("SELECT objectives, notes FROM lesson WHERE id = :lessonId")
        .param("lessonId", lessonId)
        .query((rs, row) -> new String[] {rs.getString("objectives"), rs.getString("notes")})
        .single();
  }

  /** The lessons of {@code unitIds}, ordered by unit and position. */
  List<LessonSummaryView> listLessons(Collection<UUID> unitIds) {
    if (unitIds.isEmpty()) {
      return List.of();
    }
    return jdbc.sql(
            "SELECT "
                + LESSON_SUMMARY_COLUMNS
                + " FROM lesson l WHERE l.unit_id IN (:unitIds) ORDER BY l.unit_id, l.position")
        .param("unitIds", unitIds)
        .query(LESSON_SUMMARY)
        .list();
  }

  int nextLessonPosition(UUID unitId) {
    return jdbc.sql("SELECT coalesce(max(position) + 1, 0) FROM lesson WHERE unit_id = :unitId")
        .param("unitId", unitId)
        .query(Integer.class)
        .single();
  }

  void insertLesson(
      UUID id,
      UUID unitId,
      String title,
      String objectives,
      String notes,
      Integer durationMinutes,
      int position,
      Instant now) {
    jdbc.sql(
            """
            INSERT INTO lesson (id, unit_id, title, objectives, notes, duration_minutes, position,
                                created_at, updated_at)
            VALUES (:id, :unitId, :title, :objectives, :notes, :durationMinutes, :position,
                    :now, :now)
            """)
        .param("id", id)
        .param("unitId", unitId)
        .param("title", title)
        .param("objectives", objectives)
        .param("notes", notes)
        .param("durationMinutes", durationMinutes)
        .param("position", position)
        .param("now", utc(now))
        .update();
  }

  void updateLesson(
      UUID lessonId,
      String title,
      String objectives,
      String notes,
      Integer durationMinutes,
      Instant now) {
    jdbc.sql(
            """
            UPDATE lesson
               SET title = :title, objectives = :objectives, notes = :notes,
                   duration_minutes = :durationMinutes, updated_at = :now, version = version + 1
             WHERE id = :lessonId
            """)
        .param("lessonId", lessonId)
        .param("title", title)
        .param("objectives", objectives)
        .param("notes", notes)
        .param("durationMinutes", durationMinutes)
        .param("now", utc(now))
        .update();
  }

  void setLessonBoard(UUID lessonId, UUID boardId, Instant now) {
    jdbc.sql(
            """
            UPDATE lesson SET board_id = :boardId, updated_at = :now, version = version + 1
             WHERE id = :lessonId
            """)
        .param("lessonId", lessonId)
        .param("boardId", boardId)
        .param("now", utc(now))
        .update();
  }

  /** Unlinks every lesson linked to {@code boardId}; returns how many were linked. */
  int unlinkBoard(UUID boardId, Instant now) {
    return jdbc.sql(
            """
            UPDATE lesson SET board_id = NULL, updated_at = :now, version = version + 1
             WHERE board_id = :boardId
            """)
        .param("boardId", boardId)
        .param("now", utc(now))
        .update();
  }

  /** Deletes the lesson (its resources cascade) and closes the gap it leaves. */
  void deleteLesson(LessonSummaryView lesson) {
    jdbc.sql("DELETE FROM lesson WHERE id = :lessonId").param("lessonId", lesson.id()).update();
    jdbc.sql(
            """
            UPDATE lesson SET position = position - 1
             WHERE unit_id = :unitId AND position > :position
            """)
        .param("unitId", lesson.unitId())
        .param("position", lesson.position())
        .update();
  }

  /** Sets each lesson's position to its index in {@code orderedIds}. */
  void reorderLessons(UUID unitId, List<UUID> orderedIds, Instant now) {
    for (int i = 0; i < orderedIds.size(); i++) {
      jdbc.sql(
              """
              UPDATE lesson SET position = :position, updated_at = :now, version = version + 1
               WHERE id = :lessonId AND unit_id = :unitId AND position <> :position
              """)
          .param("position", i)
          .param("now", utc(now))
          .param("lessonId", orderedIds.get(i))
          .param("unitId", unitId)
          .update();
    }
  }

  // ---- Lesson resources ----

  List<ResourceRow> listResources(UUID lessonId) {
    return jdbc.sql(
            """
            SELECT id, lesson_id, asset_id, label, position FROM lesson_resource
             WHERE lesson_id = :lessonId ORDER BY position
            """)
        .param("lessonId", lessonId)
        .query(RESOURCE)
        .list();
  }

  Optional<ResourceRow> findResource(UUID lessonId, UUID resourceId) {
    return jdbc.sql(
            """
            SELECT id, lesson_id, asset_id, label, position FROM lesson_resource
             WHERE id = :resourceId AND lesson_id = :lessonId
            """)
        .param("resourceId", resourceId)
        .param("lessonId", lessonId)
        .query(RESOURCE)
        .optional();
  }

  int nextResourcePosition(UUID lessonId) {
    return jdbc.sql(
            "SELECT coalesce(max(position) + 1, 0) FROM lesson_resource WHERE lesson_id = :lessonId")
        .param("lessonId", lessonId)
        .query(Integer.class)
        .single();
  }

  void insertResource(
      UUID id, UUID lessonId, UUID assetId, String label, int position, Instant now) {
    jdbc.sql(
            """
            INSERT INTO lesson_resource (id, lesson_id, asset_id, label, position, created_at)
            VALUES (:id, :lessonId, :assetId, :label, :position, :now)
            """)
        .param("id", id)
        .param("lessonId", lessonId)
        .param("assetId", assetId)
        .param("label", label)
        .param("position", position)
        .param("now", utc(now))
        .update();
  }

  /** Deletes the resource and closes the gap it leaves. */
  void deleteResource(ResourceRow resource) {
    jdbc.sql("DELETE FROM lesson_resource WHERE id = :resourceId")
        .param("resourceId", resource.id())
        .update();
    jdbc.sql(
            """
            UPDATE lesson_resource SET position = position - 1
             WHERE lesson_id = :lessonId AND position > :position
            """)
        .param("lessonId", resource.lessonId())
        .param("position", resource.position())
        .update();
  }

  // ---- Helpers ----

  private static Instant instant(ResultSet rs, String column) throws SQLException {
    return rs.getObject(column, OffsetDateTime.class).toInstant();
  }

  /** Binds an instant as {@code timestamptz} independently of the JVM time zone. */
  private static OffsetDateTime utc(Instant instant) {
    return instant.atOffset(ZoneOffset.UTC);
  }
}
