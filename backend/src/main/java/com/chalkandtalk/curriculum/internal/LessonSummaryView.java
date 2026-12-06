package com.chalkandtalk.curriculum.internal;

import java.util.UUID;

/** The parts of a lesson shown in a course outline. */
public record LessonSummaryView(
    UUID id, UUID unitId, String title, int position, UUID boardId, Integer durationMinutes) {}
