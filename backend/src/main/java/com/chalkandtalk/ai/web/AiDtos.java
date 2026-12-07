package com.chalkandtalk.ai.web;

import com.chalkandtalk.ai.internal.AiIntent;
import com.fasterxml.jackson.annotation.JsonAnySetter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.annotation.JsonDeserialize;

/** Request bodies of the AI endpoints (AI contract section 3.4). */
final class AiDtos {

  private AiDtos() {}

  /**
   * Collects the names of properties a request body does not define, so they can be rejected with
   * {@code 400} (contract section 3.4: "unknown fields in request bodies are rejected").
   */
  abstract static class StrictBody {

    private final List<String> unknown = new ArrayList<>();

    @JsonAnySetter
    void unknownProperty(String name, Object value) {
      unknown.add(name);
    }

    /** The unknown property names of this object, prefixed with {@code path}. */
    List<String> unknownFields(String path) {
      List<String> fields = new ArrayList<>();
      unknown.forEach(name -> fields.add(path + name));
      return fields;
    }
  }

  // ---- requests

  /** {@code POST /ai/conversations} (section 3.4). */
  static final class CreateAiConversationRequest extends StrictBody {
    private UUID boardId;
    private UUID lessonId;
    private String title;

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public UUID getBoardId() {
      return boardId;
    }

    public void setBoardId(UUID boardId) {
      this.boardId = boardId;
    }

    @Schema(nullable = true)
    public UUID getLessonId() {
      return lessonId;
    }

    public void setLessonId(UUID lessonId) {
      this.lessonId = lessonId;
    }

    @Schema(
        minLength = 1,
        maxLength = 200,
        description = "Trimmed; defaults from the first message")
    public String getTitle() {
      return title;
    }

    public void setTitle(String title) {
      this.title = title;
    }
  }

  /** {@code AiContext} (section 3.2). */
  static final class AiContextRequest extends StrictBody {
    private UUID boardId;
    private String pageId;
    private List<String> selectedElementIds;
    private UUID lessonId;

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public UUID getBoardId() {
      return boardId;
    }

    public void setBoardId(UUID boardId) {
      this.boardId = boardId;
    }

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public String getPageId() {
      return pageId;
    }

    public void setPageId(String pageId) {
      this.pageId = pageId;
    }

    @ArraySchema(maxItems = 200, uniqueItems = true)
    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public List<String> getSelectedElementIds() {
      return selectedElementIds;
    }

    public void setSelectedElementIds(List<String> selectedElementIds) {
      this.selectedElementIds = selectedElementIds;
    }

    @Schema(nullable = true, requiredMode = Schema.RequiredMode.REQUIRED)
    public UUID getLessonId() {
      return lessonId;
    }

    public void setLessonId(UUID lessonId) {
      this.lessonId = lessonId;
    }
  }

  /** {@code options.placement}. */
  static final class AiPlacement extends StrictBody {
    private Double x;
    private Double y;

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public Double getX() {
      return x;
    }

    public void setX(Double x) {
      this.x = x;
    }

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public Double getY() {
      return y;
    }

    public void setY(Double y) {
      this.y = y;
    }
  }

  /** {@code AiMessageOptions}. */
  static final class AiMessageOptions extends StrictBody {
    private AiPlacement placement;
    private Integer questionCount;

    public AiPlacement getPlacement() {
      return placement;
    }

    public void setPlacement(AiPlacement placement) {
      this.placement = placement;
    }

    @Schema(minimum = "1", maximum = "20")
    public Integer getQuestionCount() {
      return questionCount;
    }

    @JsonDeserialize(using = StrictInteger.class)
    public void setQuestionCount(Integer questionCount) {
      this.questionCount = questionCount;
    }
  }

  /** {@code POST /ai/conversations/{id}/messages} (section 3.4). */
  static final class PostAiMessageRequest extends StrictBody {
    private String text;
    private AiIntent intent;
    private AiContextRequest context;
    private AiMessageOptions options;

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED, minLength = 1, maxLength = 4000)
    public String getText() {
      return text;
    }

    public void setText(String text) {
      this.text = text;
    }

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public AiIntent getIntent() {
      return intent;
    }

    public void setIntent(AiIntent intent) {
      this.intent = intent;
    }

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    public AiContextRequest getContext() {
      return context;
    }

    public void setContext(AiContextRequest context) {
      this.context = context;
    }

    public AiMessageOptions getOptions() {
      return options;
    }

    public void setOptions(AiMessageOptions options) {
      this.options = options;
    }

    /** Every unknown property in the body, with its JSON path. */
    List<String> allUnknownFields() {
      List<String> fields = new ArrayList<>(unknownFields(""));
      if (context != null) {
        fields.addAll(context.unknownFields("context."));
      }
      if (options != null) {
        fields.addAll(options.unknownFields("options."));
        if (options.placement != null) {
          fields.addAll(options.placement.unknownFields("options.placement."));
        }
      }
      return fields;
    }
  }
}
