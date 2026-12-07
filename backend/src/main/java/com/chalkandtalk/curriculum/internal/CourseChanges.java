package com.chalkandtalk.curriculum.internal;

import java.util.Optional;

/**
 * A partial update of a course. {@code null} leaves a field unchanged; for the nullable fields an
 * empty {@link Optional} clears the value.
 */
public record CourseChanges(
    String title, String description, Optional<String> subject, Optional<String> gradeLevel) {}
