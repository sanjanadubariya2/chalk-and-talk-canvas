package com.chalkandtalk.board.internal;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Persistence of {@code board_document}. The content is passed through as JSON text, never mapped
 * to Java types: the backend does not model canvas elements (architecture section 5).
 *
 * <p>Every read and write is scoped to the owner, and to boards that are not soft-deleted.
 */
@Repository
class BoardDocumentStore {

  /** The document as stored, plus its concurrency token. */
  record StoredDocument(String content, long revision, Instant updatedAt) {}

  private static final String OWNED_LIVE_BOARD =
      """
      EXISTS (SELECT 1 FROM board b
              WHERE b.id = d.board_id AND b.owner_id = :ownerId AND b.deleted_at IS NULL)
      """;

  private final JdbcClient jdbc;

  BoardDocumentStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  void insertInitial(
      UUID boardId, int schemaVersion, String content, int contentBytes, UUID userId, Instant now) {
    jdbc.sql(
            """
            INSERT INTO board_document
              (board_id, revision, schema_version, content, content_bytes, updated_at, updated_by)
            VALUES (:boardId, 1, :schemaVersion, CAST(:content AS jsonb), :contentBytes, :now, :userId)
            """)
        .param("boardId", boardId)
        .param("schemaVersion", schemaVersion)
        .param("content", content)
        .param("contentBytes", contentBytes)
        .param("now", utc(now))
        .param("userId", userId)
        .update();
  }

  Optional<StoredDocument> find(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            "SELECT d.content::text AS content, d.revision, d.updated_at FROM board_document d"
                + " WHERE d.board_id = :boardId AND "
                + OWNED_LIVE_BOARD)
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query((rs, row) ->
            new StoredDocument(
                rs.getString("content"), rs.getLong("revision"), instant(rs, "updated_at")))
        .optional();
  }

  /**
   * Atomic compare-and-swap (database design section 3.2): replaces the content only if the stored
   * revision still equals {@code expectedRevision}. Under concurrent saves with the same expected
   * revision, PostgreSQL's row lock serialises the updates and exactly one of them matches.
   *
   * @return the new revision, or empty if the revision did not match or the board is not the
   *     owner's live board
   */
  Optional<SavedRevision> compareAndSwap(
      UUID boardId,
      UUID ownerId,
      long expectedRevision,
      int schemaVersion,
      String content,
      int contentBytes,
      Instant now) {
    return jdbc.sql(
            """
            UPDATE board_document d
               SET content = CAST(:content AS jsonb),
                   revision = d.revision + 1,
                   schema_version = :schemaVersion,
                   content_bytes = :contentBytes,
                   updated_at = :now,
                   updated_by = :ownerId
             WHERE d.board_id = :boardId
               AND d.revision = :expectedRevision
            """
                + " AND "
                + OWNED_LIVE_BOARD
                + " RETURNING d.revision, d.updated_at")
        .param("content", content)
        .param("schemaVersion", schemaVersion)
        .param("contentBytes", contentBytes)
        .param("now", utc(now))
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .param("expectedRevision", expectedRevision)
        .query((rs, row) -> new SavedRevision(rs.getLong("revision"), instant(rs, "updated_at")))
        .optional();
  }

  /**
   * Locks the owner's live board document until the transaction ends.
   *
   * @return its current revision, or empty if there is no such board
   */
  Optional<Long> lockCurrent(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            "SELECT d.revision FROM board_document d WHERE d.board_id = :boardId AND "
                + OWNED_LIVE_BOARD
                + " FOR UPDATE OF d")
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query(Long.class)
        .optional();
  }

  /**
   * Replaces the content unconditionally and increments the revision. Callers hold {@link
   * #lockCurrent} (restore).
   */
  SavedRevision overwrite(
      UUID boardId, int schemaVersion, String content, int contentBytes, UUID userId, Instant now) {
    return jdbc.sql(
            """
            UPDATE board_document d
               SET content = CAST(:content AS jsonb),
                   revision = d.revision + 1,
                   schema_version = :schemaVersion,
                   content_bytes = :contentBytes,
                   updated_at = :now,
                   updated_by = :userId
             WHERE d.board_id = :boardId
            RETURNING d.revision, d.updated_at
            """)
        .param("content", content)
        .param("schemaVersion", schemaVersion)
        .param("contentBytes", contentBytes)
        .param("now", utc(now))
        .param("userId", userId)
        .param("boardId", boardId)
        .query((rs, row) -> new SavedRevision(rs.getLong("revision"), instant(rs, "updated_at")))
        .single();
  }

  /** The current revision of the owner's live board, if it exists. */
  Optional<Long> currentRevision(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            "SELECT d.revision FROM board_document d WHERE d.board_id = :boardId AND "
                + OWNED_LIVE_BOARD)
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query(Long.class)
        .optional();
  }

  static Instant instant(ResultSet rs, String column) throws SQLException {
    return rs.getObject(column, OffsetDateTime.class).toInstant();
  }

  /** Binds an instant as {@code timestamptz} independently of the JVM time zone. */
  static OffsetDateTime utc(Instant instant) {
    return instant.atOffset(ZoneOffset.UTC);
  }
}
