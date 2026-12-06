package com.chalkandtalk.curriculum.internal;

import java.util.Optional;

/**
 * A partial update of a lesson. {@code null} leaves a field unchanged; for {@code durationMinutes}
 * an empty {@link Optional} clears the value.
 */
public record LessonChanges(
    String title, String objectives, String notes, Optional<Integer> durationMinutes) {}
