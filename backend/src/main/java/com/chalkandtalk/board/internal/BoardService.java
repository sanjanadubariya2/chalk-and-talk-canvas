package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.api.BoardDeleted;
import com.chalkandtalk.board.internal.BoardDocumentStore.StoredDocument;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.Ids;
import com.chalkandtalk.shared.api.PageResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Boards and their canvas documents (API contract section 4). Every method takes the caller's user
 * ID and treats boards owned by someone else exactly like missing boards ({@code 404}), so their
 * existence is not revealed (architecture section 6).
 */
@Service
public class BoardService {

  /** Background of the first page of a new board. */
  static final String DEFAULT_BACKGROUND_COLOR = "#FFFFFF";

  static final String DEFAULT_BACKGROUND_PATTERN = "none";

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final BoardRepository boards;
  private final BoardQueries queries;
  private final BoardDocumentStore documents;
  private final CanvasDocumentValidator validator;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  BoardService(
      BoardRepository boards,
      BoardQueries queries,
      BoardDocumentStore documents,
      CanvasDocumentValidator validator,
      ApplicationEventPublisher events,
      Clock clock) {
    this.boards = boards;
    this.queries = queries;
    this.documents = documents;
    this.validator = validator;
    this.events = events;
    this.clock = clock;
  }

  /** A loaded document and its revision, for {@code GET /boards/{id}/document}. */
  public record DocumentSnapshot(String content, long revision) {}

  @Transactional(readOnly = true)
  public PageResponse<BoardView> list(UUID ownerId, String titleFilter, int page, int size) {
    return new PageResponse<>(
        queries.list(ownerId, titleFilter, page, size),
        page,
        size,
        queries.count(ownerId, titleFilter));
  }

  /** Creates a board with its initial document: one empty page, revision 1. */
  @Transactional
  public BoardView create(UUID ownerId, String title) {
    Instant now = now();
    Board board = boards.saveAndFlush(new Board(Ids.newId(clock), ownerId, title, now));
    String content = initialDocument(board.getId(), now);
    documents.insertInitial(
        board.getId(),
        CanvasSchema.CURRENT_VERSION,
        content,
        content.getBytes(StandardCharsets.UTF_8).length,
        ownerId,
        now);
    return get(ownerId, board.getId());
  }

  @Transactional(readOnly = true)
  public BoardView get(UUID ownerId, UUID boardId) {
    return queries.find(boardId, ownerId).orElseThrow(BoardService::boardNotFound);
  }

  @Transactional
  public BoardView rename(UUID ownerId, UUID boardId, String title) {
    Board board = owned(ownerId, boardId);
    board.rename(title, now());
    boards.flush();
    return get(ownerId, boardId);
  }

  /** Soft-deletes the board and publishes {@link BoardDeleted}. */
  @Transactional
  public void delete(UUID ownerId, UUID boardId) {
    Board board = owned(ownerId, boardId);
    Instant now = now();
    board.softDelete(now);
    boards.flush();
    events.publishEvent(new BoardDeleted(board.getId(), board.getOwnerId(), now));
  }

  @Transactional(readOnly = true)
  public DocumentSnapshot getDocument(UUID ownerId, UUID boardId) {
    StoredDocument stored =
        documents.find(boardId, ownerId).orElseThrow(BoardService::boardNotFound);
    return new DocumentSnapshot(stored.content(), stored.revision());
  }

  /**
   * Validates and saves a whole document if {@code expectedRevision} is still current (ADR-005).
   *
   * @param body the raw request body, already checked against {@link
   *     CanvasSchema#MAX_DOCUMENT_BYTES}
   * @throws ApiException {@code REVISION_MISMATCH} (412) with {@code currentRevision} if another
   *     save happened first; {@code NOT_FOUND}; or a validation failure (400 or 422)
   */
  @Transactional
  public SavedRevision saveDocument(
      UUID ownerId, UUID boardId, long expectedRevision, byte[] body) {
    JsonNode document = validator.parse(body);
    validator.validate(document, boardId);
    Instant now = now();
    SavedRevision saved =
        documents
            .compareAndSwap(
                boardId,
                ownerId,
                expectedRevision,
                CanvasSchema.CURRENT_VERSION,
                new String(body, StandardCharsets.UTF_8),
                body.length,
                now)
            .orElseThrow(() -> saveRejected(ownerId, boardId, expectedRevision));
    queries.touch(boardId, now);
    return saved;
  }

  private ApiException saveRejected(UUID ownerId, UUID boardId, long expectedRevision) {
    long current =
        documents.currentRevision(boardId, ownerId).orElseThrow(BoardService::boardNotFound);
    return new ApiException(
        ErrorCode.REVISION_MISMATCH,
        "The board was changed elsewhere: revision "
            + expectedRevision
            + " is no longer current. Reload it or save a copy.",
        Map.of("currentRevision", current));
  }

  private Board owned(UUID ownerId, UUID boardId) {
    return boards
        .findByIdAndOwnerIdAndDeletedAtIsNull(boardId, ownerId)
        .orElseThrow(BoardService::boardNotFound);
  }

  private String initialDocument(UUID boardId, Instant now) {
    String pageId = Ids.newId(clock).toString();
    ObjectNode doc = JSON.createObjectNode();
    doc.put("schemaVersion", CanvasSchema.CURRENT_VERSION);
    doc.put("boardId", boardId.toString());
    ObjectNode page = doc.putObject("pages").putObject(pageId);
    page.put("id", pageId);
    page.put("title", "");
    page.putObject("background")
        .put("color", DEFAULT_BACKGROUND_COLOR)
        .put("pattern", DEFAULT_BACKGROUND_PATTERN);
    doc.putArray("pageOrder").add(pageId);
    doc.putObject("elements");
    doc.putObject("meta").put("createdAt", now.toString()).put("updatedAt", now.toString());
    return JSON.writeValueAsString(doc);
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static ApiException boardNotFound() {
    return ApiException.notFound("Board not found.");
  }
}
