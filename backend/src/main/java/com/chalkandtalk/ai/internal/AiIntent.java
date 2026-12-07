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

  /** How many proposals a reply may carry (contract section 9.10). */
  enum ProposalRule {
    /** No proposal; the canvas tool is not offered. */
    NONE,
    /** At most one. */
    AT_MOST_ONE,
    /**
     * Exactly one; a reply that ends normally without a valid one reports {@code proposalsRejected:
     * 1}.
     */
    EXACTLY_ONE
  }

  /** Section 9.10. */
  ProposalRule proposalRule() {
    return switch (this) {
      case EXPLAIN, LESSON_NOTES, SUMMARIZE -> ProposalRule.NONE;
      case GENERAL -> ProposalRule.AT_MOST_ONE;
      case WORKED_EXAMPLE, PRACTICE_QUESTIONS, WORKSHEET, MIND_MAP, TABLE ->
          ProposalRule.EXACTLY_ONE;
    };
  }

  /** The most operations one proposal may have (section 9.10); 0 when none is allowed. */
  int maxOperations() {
    return switch (this) {
      case EXPLAIN, LESSON_NOTES, SUMMARIZE -> 0;
      case WORKED_EXAMPLE, PRACTICE_QUESTIONS, GENERAL -> 40;
      case WORKSHEET -> 60;
      case MIND_MAP -> 100;
      case TABLE -> 80;
    };
  }

  /** Whether earlier messages are sent as history (contract section 8.4). */
  boolean includesHistory() {
    return this != LESSON_NOTES && this != SUMMARIZE;
  }
}
