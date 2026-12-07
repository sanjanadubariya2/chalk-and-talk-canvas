package com.chalkandtalk.board.internal;

import com.chalkandtalk.asset.api.AssetCopier;
import com.chalkandtalk.asset.api.AssetLookup;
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
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.DeserializationFeature;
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

  /** Re-serialises stored documents without changing any number (no double rounding). */
  private static final JsonMapper EXACT_JSON =
      JsonMapper.builder()
          .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
          .enable(DeserializationFeature.USE_BIG_INTEGER_FOR_INTS)
          .build();

  /** The default title of a duplicate or copy (sharing section 6): "Copy of <title>". */
  static final String COPY_TITLE_PREFIX = "Copy of ";

  static final int MAX_TITLE_LENGTH = 200;

  private final BoardRepository boards;
  private final BoardQueries queries;
  private final BoardDocumentStore documents;
  private final CanvasDocumentValidator validator;
  private final RevisionStore revisions;
  private final BoardRevisionProperties revisionProperties;
  private final AssetCopier assetCopier;
  private final AssetLookup assetLookup;
  private final ShareLinkStore shareLinks;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  BoardService(
      BoardRepository boards,
      BoardQueries queries,
      BoardDocumentStore documents,
      CanvasDocumentValidator validator,
      RevisionStore revisions,
      BoardRevisionProperties revisionProperties,
      AssetCopier assetCopier,
      AssetLookup assetLookup,
      ShareLinkStore shareLinks,
      ApplicationEventPublisher events,
      Clock clock) {
    this.boards = boards;
    this.queries = queries;
    this.documents = documents;
    this.validator = validator;
    this.revisions = revisions;
    this.revisionProperties = revisionProperties;
    this.assetCopier = assetCopier;
    this.assetLookup = assetLookup;
    this.shareLinks = shareLinks;
    this.events = events;
    this.clock = clock;
  }

  /** A loaded document and its revision, for {@code GET /boards/{id}/document}. */
  public record DocumentSnapshot(String content, long revision) {}

  @Transactional(readOnly = true)
  public PageResponse<BoardView> list(UUID ownerId, String titleFilter, int page, int size) {
    return new PageResponse<>(
        withLiveThumbnails(ownerId, queries.list(ownerId, titleFilter, page, size)),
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
    BoardView view = queries.find(boardId, ownerId).orElseThrow(BoardService::boardNotFound);
    return withLiveThumbnails(ownerId, List.of(view)).getFirst();
  }

  /**
   * Drops thumbnail references to assets that are gone: the owner can delete the thumbnail asset
   * through {@code DELETE /assets/{id}}, which only marks the row deleted, so the board column is
   * not cleared by the foreign key. One lookup per call, not per board.
   */
  private List<BoardView> withLiveThumbnails(UUID ownerId, List<BoardView> views) {
    List<UUID> ids =
        views.stream().map(BoardView::thumbnailAssetId).filter(Objects::nonNull).toList();
    if (ids.isEmpty()) {
      return views;
    }
    var live = assetLookup.findOwned(ownerId, ids);
    return views.stream()
        .map(view ->
            view.thumbnailAssetId() == null || live.containsKey(view.thumbnailAssetId())
                ? view
                : view.withoutThumbnail())
        .toList();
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
    // Database design 3.2.1: a deleted board's links are revoked in the same transaction.
    shareLinks.revokeAll(boardId, now);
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
    revisions.snapshotIfDue(
        boardId, ownerId, now, now.minus(revisionProperties.snapshotInterval()));
    queries.touch(boardId, now);
    return saved;
  }

  /** One page of the board's snapshots, newest first. */
  @Transactional(readOnly = true)
  public PageResponse<RevisionSummary> listRevisions(
      UUID ownerId, UUID boardId, int page, int size) {
    owned(ownerId, boardId);
    return new PageResponse<>(
        revisions.list(boardId, ownerId, page, size),
        page,
        size,
        revisions.count(boardId, ownerId));
  }

  /** The document as it was at a snapshotted revision. */
  @Transactional(readOnly = true)
  public String getRevision(UUID ownerId, UUID boardId, long revision) {
    owned(ownerId, boardId);
    return revisions
        .find(boardId, ownerId, revision)
        .orElseThrow(BoardService::revisionNotFound)
        .content();
  }

  /**
   * Makes a snapshotted revision the current document, as a new revision. The current document is
   * snapshotted first (whatever the interval), so a restore can itself be undone.
   */
  @Transactional
  public SavedRevision restoreRevision(UUID ownerId, UUID boardId, long revision) {
    documents.lockCurrent(boardId, ownerId).orElseThrow(BoardService::boardNotFound);
    RevisionStore.StoredRevision snapshot =
        revisions.find(boardId, ownerId, revision).orElseThrow(BoardService::revisionNotFound);
    if (snapshot.schemaVersion() != CanvasSchema.CURRENT_VERSION) {
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          HttpStatus.UNPROCESSABLE_CONTENT,
          "Revision " + revision + " uses an unsupported schemaVersion.",
          Map.of("supportedSchemaVersion", CanvasSchema.CURRENT_VERSION));
    }
    Instant now = now();
    revisions.snapshotNow(boardId, ownerId, now);
    String content = compact(EXACT_JSON.readTree(snapshot.content()));
    SavedRevision saved =
        documents.overwrite(
            boardId,
            snapshot.schemaVersion(),
            content,
            content.getBytes(StandardCharsets.UTF_8).length,
            ownerId,
            now);
    queries.touch(boardId, now);
    return saved;
  }

  /**
   * Duplicates the caller's board (API contract section 4): a new board with a deep copy of the
   * current document at revision 1 and new asset rows for the assets it references (no byte copy).
   *
   * @param title the new title, or {@code null} for "Copy of &lt;title&gt;"
   */
  @Transactional
  public BoardView duplicate(UUID ownerId, UUID boardId, String title) {
    Board source = owned(ownerId, boardId);
    StoredDocument document =
        documents.find(boardId, ownerId).orElseThrow(BoardService::boardNotFound);
    return copyBoard(
        ownerId, document.content(), ownerId, title != null ? title : copyTitle(source.getTitle()));
  }

  /**
   * Creates a board for {@code targetOwnerId} from {@code sourceContent} (Duplicate, and Copy board
   * in sharing section 6): {@code boardId} replaced, page and element IDs kept, revision 1, and
   * each asset that {@code sourceOwnerId} owns re-issued to the target owner with the document's
   * {@code assetId}s rewritten. References to anything else are left untouched; they stay
   * unreadable.
   */
  BoardView copyBoard(UUID sourceOwnerId, String sourceContent, UUID targetOwnerId, String title) {
    Instant now = now();
    Board board = boards.saveAndFlush(new Board(Ids.newId(clock), targetOwnerId, title, now));
    JsonNode document = EXACT_JSON.readTree(sourceContent);
    ((ObjectNode) document).put("boardId", board.getId().toString());
    Map<UUID, UUID> assets =
        assetCopier.copyForOwner(sourceOwnerId, AssetReferences.collect(document), targetOwnerId);
    AssetReferences.rewrite(document, assets);
    String content = compact(document);
    documents.insertInitial(
        board.getId(),
        document.path("schemaVersion").asInt(CanvasSchema.CURRENT_VERSION),
        content,
        content.getBytes(StandardCharsets.UTF_8).length,
        targetOwnerId,
        now);
    return get(targetOwnerId, board.getId());
  }

  static String copyTitle(String title) {
    String copy = COPY_TITLE_PREFIX + title;
    if (copy.length() <= MAX_TITLE_LENGTH) {
      return copy;
    }
    int end = MAX_TITLE_LENGTH;
    if (Character.isHighSurrogate(copy.charAt(end - 1))) {
      end--;
    }
    return copy.substring(0, end).strip();
  }

  private static String compact(JsonNode document) {
    return EXACT_JSON.writeValueAsString(document);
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

  private static ApiException revisionNotFound() {
    return ApiException.notFound("Revision not found.");
  }

  private static ApiException boardNotFound() {
    return ApiException.notFound("Board not found.");
  }
}
