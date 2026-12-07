package com.chalkandtalk.curriculum.internal;

import java.util.List;

/** A course with its units and lesson summaries, in order. */
public record CourseOutlineView(CourseView course, List<UnitView> units) {}
