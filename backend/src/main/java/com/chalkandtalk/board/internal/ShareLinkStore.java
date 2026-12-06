package com.chalkandtalk.board.internal;

import static com.chalkandtalk.board.internal.BoardDocumentStore.utc;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Persistence of {@code board_share_link} (database design 3.2.1). */
@Repository
class ShareLinkStore {

  /** A stored link, as needed to evaluate it. */
  record StoredLink(
      UUID id,
      UUID boardId,
      byte[] tokenHash,
      Instant createdAt,
      Instant expiresAt,
      Instant revokedAt,
      Instant lastAccessedAt) {}

  /** A usable link with the board it opens and that board's owner. */
  record ResolvedLink(UUID linkId, UUID boardId, UUID ownerId, byte[] tokenHash) {}

  private static final String COLUMNS =
      "l.id, l.board_id, l.token_hash, l.created_at, l.expires_at, l.revoked_at,"
          + " l.last_accessed_at";

  private final JdbcClient jdbc;

  ShareLinkStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Locks the owner's live board row until the transaction ends; false if there is none. */
  boolean lockOwnedBoard(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            "SELECT id FROM board WHERE id = :boardId AND owner_id = :ownerId"
                + " AND deleted_at IS NULL FOR UPDATE")
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query(UUID.class)
        .optional()
        .isPresent();
  }

  void insert(
      UUID id, UUID boardId, UUID createdBy, byte[] tokenHash, Instant now, Instant expiresAt) {
    jdbc.sql(
            """
            INSERT INTO board_share_link (id, board_id, created_by, token_hash, created_at, expires_at)
            VALUES (:id, :boardId, :createdBy, :tokenHash, :now, :expiresAt)
            """)
        .param("id", id)
        .param("boardId", boardId)
        .param("createdBy", createdBy)
        .param("tokenHash", tokenHash)
        .param("now", utc(now))
        .param("expiresAt", expiresAt == null ? null : utc(expiresAt))
        .update();
  }

  /** Links that are neither revoked nor expired at {@code now}. */
  long countActive(UUID boardId, Instant now) {
    return jdbc.sql(
            "SELECT count(*) FROM board_share_link WHERE board_id = :boardId"
                + " AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > :now)")
        .param("boardId", boardId)
        .param("now", utc(now))
        .query(Long.class)
        .single();
  }

  /** Every link of the board, newest first. */
  List<StoredLink> list(UUID boardId) {
    return jdbc.sql(
            "SELECT "
                + COLUMNS
                + " FROM board_share_link l WHERE l.board_id = :boardId"
                + " ORDER BY l.created_at DESC, l.id DESC")
        .param("boardId", boardId)
        .query(ShareLinkStore::map)
        .list();
  }

  Optional<StoredLink> find(UUID boardId, UUID linkId) {
    return jdbc.sql(
            "SELECT "
                + COLUMNS
                + " FROM board_share_link l WHERE l.board_id = :boardId AND l.id = :linkId")
        .param("boardId", boardId)
        .param("linkId", linkId)
        .query(ShareLinkStore::map)
        .optional();
  }

  /** Sets {@code revoked_at} unless the link is already revoked (then it is a no-op). */
  void revoke(UUID boardId, UUID linkId, Instant now) {
    jdbc.sql(
            "UPDATE board_share_link SET revoked_at = :now"
                + " WHERE board_id = :boardId AND id = :linkId AND revoked_at IS NULL")
        .param("now", utc(now))
        .param("boardId", boardId)
        .param("linkId", linkId)
        .update();
  }

  /** Revokes every link of the board that is not revoked yet. */
  int revokeAll(UUID boardId, Instant now) {
    return jdbc.sql(
            "UPDATE board_share_link SET revoked_at = :now"
                + " WHERE board_id = :boardId AND revoked_at IS NULL")
        .param("now", utc(now))
        .param("boardId", boardId)
        .update();
  }

  /**
   * The link with this token hash if it is usable at {@code now}: not revoked, not expired, and its
   * board not soft-deleted.
   */
  Optional<ResolvedLink> resolve(byte[] tokenHash, Instant now) {
    return jdbc.sql(
            """
            SELECT l.id, l.board_id, b.owner_id, l.token_hash
              FROM board_share_link l JOIN board b ON b.id = l.board_id
             WHERE l.token_hash = :tokenHash
               AND l.revoked_at IS NULL
               AND (l.expires_at IS NULL OR l.expires_at > :now)
               AND b.deleted_at IS NULL
            """)
        .param("tokenHash", tokenHash)
        .param("now", utc(now))
        .query((rs, row) ->
            new ResolvedLink(
                rs.getObject("id", UUID.class),
                rs.getObject("board_id", UUID.class),
                rs.getObject("owner_id", UUID.class),
                rs.getBytes("token_hash")))
        .optional();
  }

  /** Sets {@code last_accessed_at} unless it is already later than {@code notAfter}. */
  void touch(UUID linkId, Instant now, Instant notAfter) {
    jdbc.sql(
            "UPDATE board_share_link SET last_accessed_at = :now WHERE id = :id"
                + " AND (last_accessed_at IS NULL OR last_accessed_at <= :notAfter)")
        .param("now", utc(now))
        .param("id", linkId)
        .param("notAfter", utc(notAfter))
        .update();
  }

  private static StoredLink map(ResultSet rs, int row) throws SQLException {
    return new StoredLink(
        rs.getObject("id", UUID.class),
        rs.getObject("board_id", UUID.class),
        rs.getBytes("token_hash"),
        instantOrNull(rs, "created_at"),
        instantOrNull(rs, "expires_at"),
        instantOrNull(rs, "revoked_at"),
        instantOrNull(rs, "last_accessed_at"));
  }

  private static Instant instantOrNull(ResultSet rs, String column) throws SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value == null ? null : value.toInstant();
  }
}
