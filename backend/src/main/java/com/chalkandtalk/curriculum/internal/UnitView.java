package com.chalkandtalk.curriculum.internal;

import java.util.List;
import java.util.UUID;

/** A unit with its lessons in order. */
public record UnitView(
    UUID id, UUID courseId, String title, int position, List<LessonSummaryView> lessons) {}
