package com.chalkandtalk.ai.internal;

/** {@code AiIntent} (AI contract section 3.1). The names are the wire values. */
public enum AiIntent {
  EXPLAIN,
  WORKED_EXAMPLE,
  PRACTICE_QUESTIONS,
  LESSON_NOTES,
  GENERAL,
  SUMMARIZE,
  WORKSHEET,
  MIND_MAP,
  TABLE;

  /**
   * The allowed {@code options.questionCount} range, or {@code null} if the option is not allowed.
   */
  int[] questionCountRange() {
    return switch (this) {
      case PRACTICE_QUESTIONS -> new int[] {1, 10};
      case WORKSHEET -> new int[] {1, 20};
      default -> null;
    };
  }

  /** Whether earlier messages are sent as history (contract section 8.4). */
  boolean includesHistory() {
    return this != LESSON_NOTES && this != SUMMARIZE;
  }
}
