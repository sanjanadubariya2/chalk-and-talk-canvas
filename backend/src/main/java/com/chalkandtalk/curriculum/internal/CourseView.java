package com.chalkandtalk.curriculum.internal;

import java.time.Instant;
import java.util.UUID;

/** A live course with its unit count. */
public record CourseView(
    UUID id,
    String title,
    String description,
    String subject,
    String gradeLevel,
    int unitCount,
    Instant createdAt,
    Instant updatedAt) {}
