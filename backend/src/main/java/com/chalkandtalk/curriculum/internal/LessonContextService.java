package com.chalkandtalk.curriculum.internal;

import com.chalkandtalk.curriculum.api.LessonContextQuery;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** {@link LessonContextQuery}: ownership is checked through the course, as everywhere else. */
@Service
class LessonContextService implements LessonContextQuery {

  private final JdbcClient jdbc;

  LessonContextService(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  @Transactional(readOnly = true)
  public boolean exists(UUID ownerId, UUID lessonId) {
    return jdbc.sql(
            """
            SELECT EXISTS (
              SELECT 1 FROM lesson l
                JOIN course_unit u ON u.id = l.unit_id
                JOIN course c ON c.id = u.course_id
               WHERE l.id = :lessonId AND c.owner_id = :ownerId AND c.deleted_at IS NULL)
            """)
        .param("lessonId", lessonId)
        .param("ownerId", ownerId)
        .query(Boolean.class)
        .single();
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<LessonContext> find(UUID ownerId, UUID lessonId) {
    List<String> labels =
        jdbc.sql(
                """
                SELECT r.label FROM lesson_resource r
                  JOIN lesson l ON l.id = r.lesson_id
                  JOIN course_unit u ON u.id = l.unit_id
                  JOIN course c ON c.id = u.course_id
                 WHERE r.lesson_id = :lessonId AND c.owner_id = :ownerId AND c.deleted_at IS NULL
                 ORDER BY r.position
                """)
            .param("lessonId", lessonId)
            .param("ownerId", ownerId)
            .query(String.class)
            .list();
    return jdbc.sql(
            """
            SELECT c.title AS course_title, c.subject, c.grade_level, u.title AS unit_title,
                   l.title AS lesson_title, l.duration_minutes, l.objectives, l.notes
              FROM lesson l
              JOIN course_unit u ON u.id = l.unit_id
              JOIN course c ON c.id = u.course_id
             WHERE l.id = :lessonId AND c.owner_id = :ownerId AND c.deleted_at IS NULL
            """)
        .param("lessonId", lessonId)
        .param("ownerId", ownerId)
        .query((rs, row) ->
            new LessonContext(
                rs.getString("course_title"),
                rs.getString("subject"),
                rs.getString("grade_level"),
                rs.getString("unit_title"),
                rs.getString("lesson_title"),
                (Integer) rs.getObject("duration_minutes"),
                rs.getString("objectives"),
                rs.getString("notes"),
                labels))
        .optional();
  }
}
