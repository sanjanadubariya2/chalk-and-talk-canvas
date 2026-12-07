package com.chalkandtalk.ai.internal;

import java.util.List;
import java.util.UUID;

/**
 * A validated {@code PostAiMessageRequest} (AI contract section 3.4): the web layer has checked
 * types, lengths and ranges; ownership and the document checks happen in {@link AiService}.
 *
 * @param text the trimmed message, 1 to 4,000 characters
 * @param placement the top-left for inserted content, or {@code null}
 * @param questionCount the number of questions, or {@code null} for the intent's default
 */
public record MessageCommand(
    String text,
    AiIntent intent,
    UUID boardId,
    String pageId,
    List<String> selectedElementIds,
    UUID lessonId,
    Placement placement,
    Integer questionCount) {

  public record Placement(double x, double y) {}
}
