package com.chalkandtalk.curriculum.api;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Read access to a lesson for the AI assistant's context (AI contract section 8.2, A3-T7). The
 * {@code ai} module uses this instead of reading curriculum tables.
 */
public interface LessonContextQuery {

  /** Whether {@code ownerId} owns the lesson and its course is not soft-deleted (contract R4). */
  boolean exists(UUID ownerId, UUID lessonId);

  /**
   * The lesson with its unit and course, if {@code ownerId} owns it and its course is not
   * soft-deleted; otherwise empty, exactly as if it did not exist (contract R4).
   */
  Optional<LessonContext> find(UUID ownerId, UUID lessonId);

  /** What the assistant may know about a lesson. Resource filenames are never included. */
  record LessonContext(
      String courseTitle,
      String subject,
      String gradeLevel,
      String unitTitle,
      String lessonTitle,
      Integer durationMinutes,
      String objectives,
      String notes,
      List<String> resourceLabels) {}
}
