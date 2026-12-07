package com.chalkandtalk.ai.web;

import com.chalkandtalk.ai.internal.AiIntent;
import com.chalkandtalk.ai.internal.AiResponses.AiConversation;
import com.chalkandtalk.ai.internal.AiResponses.AiConversationSummary;
import com.chalkandtalk.ai.internal.AiService;
import com.chalkandtalk.ai.internal.AiService.PreparedStream;
import com.chalkandtalk.ai.internal.AiStreamer;
import com.chalkandtalk.ai.internal.MessageCommand;
import com.chalkandtalk.ai.web.AiDtos.AiContextRequest;
import com.chalkandtalk.ai.web.AiDtos.AiMessageOptions;
import com.chalkandtalk.ai.web.AiDtos.CreateAiConversationRequest;
import com.chalkandtalk.ai.web.AiDtos.PostAiMessageRequest;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.PageResponse;
import com.chalkandtalk.shared.api.ProblemTypes;
import com.chalkandtalk.shared.api.RequestIds;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

/**
 * The AI assistant endpoints (AI contract section 4). The feature gate, media type and body size
 * are checked by {@link AiRequestFilter}; this controller validates the body, then hands over to
 * {@link AiService} for ownership, context, conflicts and limits.
 */
@RestController
@RequestMapping("/api/v1/ai/conversations")
@Tag(name = "AI assistant")
class AiConversationController {

  static final MediaType EVENT_STREAM =
      new MediaType("text", "event-stream", java.nio.charset.StandardCharsets.UTF_8);

  private static final int MAX_TEXT = 4000;
  private static final int MAX_SELECTION = 200;
  private static final int MAX_TITLE = 200;
  private static final double MAX_COORDINATE = 1_000_000;
  private static final Pattern ID = Pattern.compile("[0-9a-fA-F-]{36}");

  private final AiService ai;
  private final AiStreamer streamer;
  private final CurrentUser currentUser;

  AiConversationController(AiService ai, AiStreamer streamer, CurrentUser currentUser) {
    this.ai = ai;
    this.streamer = streamer;
    this.currentUser = currentUser;
  }

  @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(summary = "Create a conversation bound to one board")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<AiConversation> create(@RequestBody CreateAiConversationRequest body) {
    List<String> unknown = body.unknownFields("");
    if (!unknown.isEmpty()) {
      throw unknownField(unknown.getFirst());
    }
    if (body.getBoardId() == null) {
      throw invalid("boardId", "must not be null");
    }
    String title = body.getTitle() == null ? null : body.getTitle().strip();
    if (title != null && (title.isEmpty() || title.length() > MAX_TITLE)) {
      throw invalid("title", "must be 1 to 200 characters");
    }
    AiConversation created =
        ai.create(currentUser.requireId(), body.getBoardId(), body.getLessonId(), title);
    return ResponseEntity.created(URI.create("/api/v1/ai/conversations/" + created.id()))
        .body(created);
  }

  @GetMapping
  @Operation(
      summary = "List the caller's conversations, newest first",
      description = "Summaries only. Available while the AI assistant is disabled.")
  PageResponse<AiConversationSummary> list(
      @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
      @RequestParam(defaultValue = "" + PageResponse.DEFAULT_SIZE)
          @Min(1)
          @Max(PageResponse.MAX_SIZE)
          int size,
      @RequestParam(required = false) UUID boardId) {
    return ai.list(currentUser.requireId(), boardId, page, size);
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get a conversation with all its messages")
  AiConversation get(@PathVariable UUID id) {
    return ai.get(currentUser.requireId(), id);
  }

  @DeleteMapping("/{id}")
  @Operation(
      summary = "Delete a conversation and its messages",
      description = "Available while the AI assistant is disabled. Usage records are kept.")
  @ApiResponse(responseCode = "204", description = "Deleted")
  @ApiResponse(responseCode = "409", description = "reason STREAM_IN_PROGRESS")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    ai.delete(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }

  @PostMapping(path = "/{id}/messages", consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      summary = "Send a message and stream the reply as Server-Sent Events",
      description =
          "Every check runs before the stream starts and fails as application/problem+json."
              + " Once the response is text/event-stream, failures arrive as an `error` event."
              + " Events: delta, proposal, done, error (AI contract section 5).")
  @ApiResponse(
      responseCode = "200",
      description = "The reply stream",
      content = @Content(mediaType = "text/event-stream", schema = @Schema(type = "string")))
  ResponseEntity<StreamingResponseBody> post(
      @PathVariable UUID id, @RequestBody PostAiMessageRequest body, HttpServletResponse response) {
    // Section 6.4: captured here, on the request thread, before the response is committed.
    UUID ownerId = currentUser.requireId();
    String requestId = RequestIds.current();
    MessageCommand command = validate(body);
    PreparedStream prepared = ai.prepare(ownerId, requestId, id, command);
    StreamingResponseBody stream =
        out -> streamer.stream(prepared, new ResponseFlushingStream(out, response));
    return ResponseEntity.ok()
        .contentType(EVENT_STREAM)
        .cacheControl(CacheControl.noCache().noTransform())
        .header("X-Accel-Buffering", "no")
        .body(stream);
  }

  /**
   * The body stream with a {@code flush()} that reaches the network. Since Spring Framework 7.0.6
   * the stream handed to a {@link StreamingResponseBody} ignores {@code flush()} unless the {@code
   * spring.http.response.flush.enabled} Spring property is set (ServletServerHttpResponse); the
   * response itself has to be flushed. Every event must reach the client as it is written (AI
   * contract section 5), and a failed flush is how a closed connection is noticed (section 6.1), so
   * flushing goes to {@link HttpServletResponse#flushBuffer()}. Closing is left to Spring MVC.
   */
  static final class ResponseFlushingStream extends FilterOutputStream {

    private final HttpServletResponse response;

    ResponseFlushingStream(OutputStream out, HttpServletResponse response) {
      super(out);
      this.response = response;
    }

    @Override
    public void write(byte[] bytes, int offset, int length) throws IOException {
      out.write(bytes, offset, length);
    }

    @Override
    public void flush() throws IOException {
      response.flushBuffer();
    }

    @Override
    public void close() throws IOException {
      flush();
    }
  }

  /** DTO validation (section 3.4); the first failing field is reported. */
  private static MessageCommand validate(PostAiMessageRequest body) {
    List<String> unknown = body.allUnknownFields();
    if (!unknown.isEmpty()) {
      throw unknownField(unknown.getFirst());
    }
    String text = body.getText() == null ? null : body.getText().strip();
    if (text == null || text.isEmpty()) {
      throw invalid("text", "must not be blank");
    }
    if (text.length() > MAX_TEXT) {
      throw invalid("text", "Messages can be at most 4,000 characters");
    }
    AiIntent intent = body.getIntent();
    if (intent == null) {
      throw invalid("intent", "must not be null");
    }
    AiContextRequest context = body.getContext();
    if (context == null) {
      throw invalid("context", "must not be null");
    }
    if (context.getBoardId() == null) {
      throw invalid("context.boardId", "must not be null");
    }
    if (context.getPageId() == null || !ID.matcher(context.getPageId()).matches()) {
      throw invalid("context.pageId", "must be a page ID");
    }
    List<String> selected = context.getSelectedElementIds();
    if (selected == null) {
      throw invalid("context.selectedElementIds", "must not be null");
    }
    if (selected.size() > MAX_SELECTION) {
      throw invalid("context.selectedElementIds", "must have at most 200 elements");
    }
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < selected.size(); i++) {
      String element = selected.get(i);
      if (element == null || !ID.matcher(element).matches()) {
        throw invalid("context.selectedElementIds[" + i + "]", "must be an element ID");
      }
      if (!seen.add(element)) {
        throw invalid("context.selectedElementIds[" + i + "]", "is a duplicate");
      }
    }
    MessageCommand.Placement placement = null;
    Integer questionCount = null;
    AiMessageOptions options = body.getOptions();
    if (options != null) {
      if (options.getPlacement() != null) {
        Double x = options.getPlacement().getX();
        Double y = options.getPlacement().getY();
        if (!coordinate(x)) {
          throw invalid("options.placement.x", "must be a finite number up to 1,000,000");
        }
        if (!coordinate(y)) {
          throw invalid("options.placement.y", "must be a finite number up to 1,000,000");
        }
        placement = new MessageCommand.Placement(x, y);
      }
      questionCount = options.getQuestionCount();
      if (questionCount != null) {
        int max =
            switch (intent) {
              case PRACTICE_QUESTIONS -> 10;
              case WORKSHEET -> 20;
              default -> 0;
            };
        if (max == 0) {
          throw invalid(
              "options.questionCount", "is only allowed with PRACTICE_QUESTIONS and WORKSHEET");
        }
        if (questionCount < 1 || questionCount > max) {
          throw invalid("options.questionCount", "must be between 1 and " + max);
        }
      }
    }
    return new MessageCommand(
        text,
        intent,
        context.getBoardId(),
        context.getPageId(),
        new ArrayList<>(selected),
        context.getLessonId(),
        placement,
        questionCount);
  }

  private static boolean coordinate(Double value) {
    return value != null && Double.isFinite(value) && Math.abs(value) <= MAX_COORDINATE;
  }

  private static ApiException unknownField(String field) {
    return invalid(field, "is not a known field");
  }

  private static ApiException invalid(String field, String message) {
    return new ApiException(
        ErrorCode.VALIDATION_FAILED,
        field + " " + message,
        Map.of(ProblemTypes.ERRORS, List.of(Map.of("field", field, "message", message))));
  }
}
