package com.chalkandtalk.ai.internal;

import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/** Response bodies of the AI endpoints (AI contract section 3.3). */
public final class AiResponses {

  private AiResponses() {}

  /** {@code AiConversationSummary} (section 3.3). */
  public record AiConversationSummary(
      UUID id,
      String title,
      @Schema(nullable = true) UUID boardId,
      @Schema(nullable = true) UUID lessonId,
      int messageCount,
      Instant createdAt,
      Instant updatedAt) {}

  /** {@code AiConversation}: the summary plus every message, oldest first. */
  public record AiConversation(
      UUID id,
      String title,
      @Schema(nullable = true) UUID boardId,
      @Schema(nullable = true) UUID lessonId,
      int messageCount,
      Instant createdAt,
      Instant updatedAt,
      List<AiMessage> messages) {}

  /** {@code AiContext} as stored with a USER message. */
  public record AiContext(
      UUID boardId,
      String pageId,
      List<String> selectedElementIds,
      @Schema(nullable = true) UUID lessonId) {}

  public record AiUsage(long inputTokens, long outputTokens) {}

  public record AiMessageError(String code, String message) {}

  /** {@code AiMessage}. */
  public record AiMessage(
      UUID id,
      @Schema(allowableValues = {"USER", "ASSISTANT"}) String role,
      @Schema(allowableValues = {"COMPLETE", "STREAMING", "FAILED", "CANCELLED"}) String status,
      @Schema(nullable = true) AiIntent intent,
      @Schema(nullable = true) AiContext context,
      @ArraySchema(
              schema =
                  @Schema(
                      description =
                          "AiContentBlock: {type:'text', text} or {type:'proposal', proposal}"))
          List<JsonNode> content,
      @Schema(nullable = true) AiUsage usage,
      @Schema(nullable = true) AiMessageError error,
      Instant createdAt) {}
}
