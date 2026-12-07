package com.chalkandtalk.ai.internal;

import com.chalkandtalk.ai.internal.AiResponses.AiContext;
import com.chalkandtalk.ai.internal.AiResponses.AiConversation;
import com.chalkandtalk.ai.internal.AiResponses.AiConversationSummary;
import com.chalkandtalk.ai.internal.AiResponses.AiMessage;
import com.chalkandtalk.ai.internal.AiResponses.AiMessageError;
import com.chalkandtalk.ai.internal.AiResponses.AiUsage;
import com.chalkandtalk.ai.internal.AiStore.ConversationRow;
import com.chalkandtalk.ai.internal.AiStore.MessageRow;
import com.chalkandtalk.board.api.BoardDocumentQuery;
import com.chalkandtalk.board.api.BoardDocumentQuery.CurrentDocument;
import com.chalkandtalk.curriculum.api.LessonContextQuery;
import com.chalkandtalk.curriculum.api.LessonContextQuery.LessonContext;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.Ids;
import com.chalkandtalk.shared.api.PageResponse;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Conversations and the pre-stream half of {@code POST .../messages} (AI contract sections 4, 2.3,
 * 8 and 11). Every check runs on the request thread, in the contract's order, before anything is
 * stored; the stream itself is run by {@link AiStreamer}.
 */
@Service
public class AiService {

  /** Contract section 11.4. */
  static final int MAX_MESSAGES = 100;

  static final JsonMapper JSON = JsonMapper.builder().build();

  private final AiStore store;
  private final AiLimits limits;
  private final AiGate gate;
  private final AiProperties properties;
  private final BoardDocumentQuery boards;
  private final LessonContextQuery lessons;
  private final TransactionTemplate transactions;
  private final Clock clock;

  AiService(
      AiStore store,
      AiLimits limits,
      AiGate gate,
      AiProperties properties,
      BoardDocumentQuery boards,
      LessonContextQuery lessons,
      TransactionTemplate transactions,
      Clock clock) {
    this.store = store;
    this.limits = limits;
    this.gate = gate;
    this.properties = properties;
    this.boards = boards;
    this.lessons = lessons;
    this.transactions = transactions;
    this.clock = clock;
  }

  // ---- conversations

  /** {@code POST /ai/conversations} (section 4.1). */
  public AiConversation create(UUID ownerId, UUID boardId, UUID lessonId, String title) {
    if (boards.findCurrent(boardId, ownerId).isEmpty()) {
      throw ApiException.notFound("Board not found");
    }
    if (lessonId != null && !lessons.exists(ownerId, lessonId)) {
      throw ApiException.notFound("Lesson not found");
    }
    limits.admitConversation(ownerId);
    UUID id = Ids.newId(clock);
    store.insertConversation(id, ownerId, boardId, lessonId, title, now());
    return get(ownerId, id);
  }

  /** {@code GET /ai/conversations} (section 4.2): summaries only, never content. */
  public PageResponse<AiConversationSummary> list(UUID ownerId, UUID boardId, int page, int size) {
    return new PageResponse<>(
        store.list(ownerId, boardId, page, size).stream().map(AiService::summary).toList(),
        page,
        size,
        store.count(ownerId, boardId));
  }

  /** {@code GET /ai/conversations/{id}} (section 4.3). */
  public AiConversation get(UUID ownerId, UUID id) {
    ConversationRow row = store.find(id, ownerId).orElseThrow(AiService::conversationNotFound);
    List<AiMessage> messages = store.messages(id).stream().map(AiService::message).toList();
    return new AiConversation(
        row.id(),
        row.title(),
        row.boardId(),
        row.lessonId(),
        row.messageCount(),
        row.createdAt(),
        row.updatedAt(),
        messages);
  }

  /** {@code DELETE /ai/conversations/{id}} (section 4.5): a hard delete; usage rows stay. */
  public void delete(UUID ownerId, UUID id) {
    transactions.executeWithoutResult(status -> {
      store.lock(id, ownerId).orElseThrow(AiService::conversationNotFound);
      if (store.hasStreaming(id)) {
        throw streamInProgress();
      }
      store.delete(id);
    });
  }

  // ---- messages

  /**
   * Runs every pre-stream check for one message and, when all pass, stores the USER message and a
   * STREAMING ASSISTANT message. The returned stream holds a concurrency slot that {@link
   * AiStreamer} releases.
   *
   * @param requestId the request ID captured on the request thread (section 6.4)
   */
  public PreparedStream prepare(
      UUID ownerId, String requestId, UUID conversationId, MessageCommand command) {
    // 6. Ownership and existence.
    ConversationRow conversation =
        store.find(conversationId, ownerId).orElseThrow(AiService::conversationNotFound);
    LessonContext lesson = null;
    if (command.lessonId() != null) {
      lesson =
          lessons
              .find(ownerId, command.lessonId())
              .orElseThrow(() -> ApiException.notFound("Lesson not found"));
    }
    if (conversation.boardId() == null) {
      throw conflict("BOARD_UNAVAILABLE", "The board for this conversation was deleted");
    }
    // 7. Context against the saved document.
    if (!conversation.boardId().equals(command.boardId())) {
      throw invalid("context.boardId", "This conversation belongs to a different board");
    }
    CurrentDocument document =
        boards
            .findCurrent(conversation.boardId(), ownerId)
            .orElseThrow(
                () -> conflict("BOARD_UNAVAILABLE", "The board for this conversation was deleted"));
    validateContext(document.content(), command);
    // 8. State conflicts.
    if (store.hasStreaming(conversationId)) {
      throw streamInProgress();
    }
    if (conversation.messageCount() + 2 > MAX_MESSAGES) {
      throw conversationFull();
    }
    // 9. Rate limits and quotas; counted only now that every other check passed.
    AiLimits.Slot slot = limits.admitMessage(ownerId);
    try {
      List<MessageRow> previous = store.messages(conversationId);
      UUID userMessageId = Ids.newId(clock);
      UUID assistantMessageId = Ids.newId(clock);
      Instant now = now();
      transactions.executeWithoutResult(status -> {
        ConversationRow locked =
            store.lock(conversationId, ownerId).orElseThrow(AiService::conversationNotFound);
        if (locked.messageCount() + 2 > MAX_MESSAGES) {
          throw conversationFull();
        }
        store.insertUserMessage(
            userMessageId,
            conversationId,
            command.intent().name(),
            contextJson(command),
            JSON.writeValueAsString(List.of(Map.of("type", "text", "text", command.text()))),
            now);
        try {
          store.insertStreamingMessage(
              assistantMessageId,
              conversationId,
              gate.provider().id(),
              gate.model(),
              document.revision(),
              now.plus(1, ChronoUnit.MICROS));
        } catch (DuplicateKeyException e) {
          // ux_ai_message_one_streaming: another request won the race (section 6.3).
          throw streamInProgress();
        }
        String title =
            locked.messageCount() == 0 && locked.titleIsDefault()
                ? Text.titleFrom(command.text())
                : locked.title();
        store.touch(conversationId, title, now);
      });
      ContextAssembler.Assembled assembled =
          ContextAssembler.assemble(
              new ContextAssembler.Input(
                  command.intent(),
                  document.title(),
                  document.content(),
                  command.pageId(),
                  command.selectedElementIds(),
                  lesson,
                  history(previous),
                  command.text(),
                  command.questionCount()));
      LayoutTools.Tool tool = LayoutTools.forIntent(command.intent());
      return new PreparedStream(
          ownerId,
          requestId,
          conversationId,
          userMessageId,
          assistantMessageId,
          document.revision(),
          new ProposalBuilder.Target(
              command.intent(),
              conversation.boardId(),
              command.pageId(),
              document.revision(),
              document.content(),
              List.copyOf(command.selectedElementIds()),
              command.placement()),
          gate.provider(),
          new AiProvider.Request(
              requestId,
              gate.model(),
              assembled.system(),
              assembled.data(),
              assembled.history(),
              command.text(),
              properties.maxOutputTokens(),
              tool == null ? null : tool.offer()),
          assembled.characters(),
          slot);
    } catch (RuntimeException e) {
      // Not accepted (for example a 409 from the re-checks in the transaction): un-count it.
      slot.reject();
      throw e;
    }
  }

  /** Everything the stream needs, captured on the request thread (section 6.4). */
  public record PreparedStream(
      UUID ownerId,
      String requestId,
      UUID conversationId,
      UUID userMessageId,
      UUID assistantMessageId,
      long contextRevision,
      ProposalBuilder.Target proposalTarget,
      AiProvider provider,
      AiProvider.Request request,
      int inputCharacters,
      AiLimits.Slot slot) {}

  private static void validateContext(JsonNode document, MessageCommand command) {
    JsonNode page = document.path("pages").path(command.pageId());
    if (!page.isObject()) {
      throw invalid("context.pageId", "is not a page of the board");
    }
    JsonNode elements = document.path("elements");
    List<String> selected = command.selectedElementIds();
    for (int i = 0; i < selected.size(); i++) {
      JsonNode element = elements.path(selected.get(i));
      if (!element.isObject() || !command.pageId().equals(element.path("pageId").asString(null))) {
        throw invalid("context.selectedElementIds[" + i + "]", "is not an element on the page");
      }
    }
  }

  private static List<ContextAssembler.HistoryItem> history(List<MessageRow> rows) {
    List<ContextAssembler.HistoryItem> items = new ArrayList<>();
    for (MessageRow row : rows) {
      if (row.status().equals("STREAMING")) {
        continue;
      }
      StringBuilder text = new StringBuilder();
      List<String> summaries = new ArrayList<>();
      for (JsonNode block : JSON.readTree(row.contentJson())) {
        String type = block.path("type").asString("");
        if (type.equals("text")) {
          text.append(block.path("text").asString(""));
        } else if (type.equals("proposal")) {
          summaries.add(block.path("proposal").path("summary").asString(""));
        }
      }
      items.add(
          new ContextAssembler.HistoryItem(
              row.role().equals("ASSISTANT"),
              text.toString(),
              summaries,
              row.status().equals("COMPLETE")));
    }
    return items;
  }

  private static String contextJson(MessageCommand command) {
    ObjectNode context = JSON.createObjectNode();
    context.put("boardId", command.boardId().toString());
    context.put("pageId", command.pageId());
    ArrayNode selected = context.putArray("selectedElementIds");
    command.selectedElementIds().forEach(selected::add);
    if (command.lessonId() == null) {
      context.putNull("lessonId");
    } else {
      context.put("lessonId", command.lessonId().toString());
    }
    return JSON.writeValueAsString(context);
  }

  // ---- mapping

  private static AiConversationSummary summary(ConversationRow row) {
    return new AiConversationSummary(
        row.id(),
        row.title(),
        row.boardId(),
        row.lessonId(),
        row.messageCount(),
        row.createdAt(),
        row.updatedAt());
  }

  static AiMessage message(MessageRow row) {
    boolean user = row.role().equals("USER");
    AiContext context = null;
    if (row.contextJson() != null) {
      JsonNode node = JSON.readTree(row.contextJson());
      List<String> selected = new ArrayList<>();
      node.path("selectedElementIds").forEach(id -> selected.add(id.asString()));
      context =
          new AiContext(
              UUID.fromString(node.path("boardId").asString()),
              node.path("pageId").asString(),
              selected,
              node.path("lessonId").isString()
                  ? UUID.fromString(node.path("lessonId").asString())
                  : null);
    }
    List<JsonNode> content = new ArrayList<>();
    JSON.readTree(row.contentJson()).forEach(content::add);
    boolean finished = !user && !row.status().equals("STREAMING");
    AiUsage usage =
        finished && row.inputTokens() != null && row.outputTokens() != null
            ? new AiUsage(row.inputTokens(), row.outputTokens())
            : null;
    AiMessageError error =
        !user && row.status().equals("FAILED")
            ? new AiMessageError(
                StreamError.codeFor(row.errorCode()), StreamError.messageFor(row.errorCode()))
            : null;
    return new AiMessage(
        row.id(),
        row.role(),
        row.status(),
        user && row.intent() != null ? AiIntent.valueOf(row.intent()) : null,
        user ? context : null,
        content,
        usage,
        error,
        row.createdAt());
  }

  // ---- errors

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static ApiException conversationNotFound() {
    return ApiException.notFound("Conversation not found");
  }

  static ApiException streamInProgress() {
    return conflict("STREAM_IN_PROGRESS", "A reply is already streaming in this conversation");
  }

  private static ApiException conversationFull() {
    return conflict("CONVERSATION_FULL", "This conversation has reached 100 messages");
  }

  private static ApiException conflict(String reason, String detail) {
    return new ApiException(ErrorCode.CONFLICT, detail, Map.of("reason", reason));
  }

  static ApiException invalid(String field, String message) {
    return new ApiException(
        ErrorCode.VALIDATION_FAILED,
        field + " " + message,
        Map.of(ProblemTypes.ERRORS, List.of(Map.of("field", field, "message", message))));
  }
}
