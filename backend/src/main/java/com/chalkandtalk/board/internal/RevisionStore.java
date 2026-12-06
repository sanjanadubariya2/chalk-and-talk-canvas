package com.chalkandtalk.board.internal;

import static com.chalkandtalk.board.internal.BoardDocumentStore.instant;
import static com.chalkandtalk.board.internal.BoardDocumentStore.utc;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Persistence of {@code board_document_revision}. Snapshots are copied from {@code board_document}
 * inside the database, so the (up to 5 MB) content never travels through the application for them.
 * Reads are scoped to the owner's live board.
 */
@Repository
class RevisionStore {

  /** A snapshot's content as stored. */
  record StoredRevision(long revision, int schemaVersion, String content) {}

  private static final String OWNED_LIVE_BOARD =
      """
      EXISTS (SELECT 1 FROM board b
              WHERE b.id = r.board_id AND b.owner_id = :ownerId AND b.deleted_at IS NULL)
      """;

  private final JdbcClient jdbc;

  RevisionStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * Snapshots the current document unless a snapshot of this board is newer than {@code notBefore}.
   * Call it in the saving transaction, after the compare-and-swap: the row lock that the update
   * holds on {@code board_document} serialises concurrent saves of the board, so two of them cannot
   * both decide that a snapshot is due.
   *
   * @return whether a snapshot was taken
   */
  boolean snapshotIfDue(UUID boardId, UUID userId, Instant now, Instant notBefore) {
    return jdbc.sql(
                """
                INSERT INTO board_document_revision
                  (board_id, revision, schema_version, content, created_at, created_by)
                SELECT d.board_id, d.revision, d.schema_version, d.content, :now, :userId
                  FROM board_document d
                 WHERE d.board_id = :boardId
                   AND NOT EXISTS (SELECT 1 FROM board_document_revision r
                                    WHERE r.board_id = :boardId AND r.created_at > :notBefore)
                ON CONFLICT (board_id, revision) DO NOTHING
                """)
            .param("boardId", boardId)
            .param("userId", userId)
            .param("now", utc(now))
            .param("notBefore", utc(notBefore))
            .update()
        > 0;
  }

  /** Snapshots the current document regardless of the interval (before a restore). */
  void snapshotNow(UUID boardId, UUID userId, Instant now) {
    jdbc.sql(
            """
            INSERT INTO board_document_revision
              (board_id, revision, schema_version, content, created_at, created_by)
            SELECT d.board_id, d.revision, d.schema_version, d.content, :now, :userId
              FROM board_document d WHERE d.board_id = :boardId
            ON CONFLICT (board_id, revision) DO NOTHING
            """)
        .param("boardId", boardId)
        .param("userId", userId)
        .param("now", utc(now))
        .update();
  }

  /** One page of the owner's snapshots of the board, newest revision first. */
  List<RevisionSummary> list(UUID boardId, UUID ownerId, int page, int size) {
    return jdbc.sql(
            "SELECT r.revision, r.created_at FROM board_document_revision r"
                + " WHERE r.board_id = :boardId AND "
                + OWNED_LIVE_BOARD
                + " ORDER BY r.revision DESC LIMIT :size OFFSET :offset")
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .param("size", size)
        .param("offset", (long) page * size)
        .query((rs, row) -> new RevisionSummary(rs.getLong("revision"), instant(rs, "created_at")))
        .list();
  }

  long count(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            "SELECT count(*) FROM board_document_revision r WHERE r.board_id = :boardId AND "
                + OWNED_LIVE_BOARD)
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query(Long.class)
        .single();
  }

  Optional<StoredRevision> find(UUID boardId, UUID ownerId, long revision) {
    return jdbc.sql(
            "SELECT r.revision, r.schema_version, r.content::text AS content"
                + " FROM board_document_revision r"
                + " WHERE r.board_id = :boardId AND r.revision = :revision AND "
                + OWNED_LIVE_BOARD)
        .param("boardId", boardId)
        .param("revision", revision)
        .param("ownerId", ownerId)
        .query((rs, row) ->
            new StoredRevision(
                rs.getLong("revision"), rs.getInt("schema_version"), rs.getString("content")))
        .optional();
  }

  /**
   * Deletes all but the newest {@code retain} snapshots of every board.
   *
   * @return how many snapshots were deleted
   */
  int prune(int retain) {
    return jdbc.sql(
            """
            DELETE FROM board_document_revision r
             USING (SELECT board_id, revision,
                           row_number() OVER (PARTITION BY board_id ORDER BY revision DESC) AS rank
                      FROM board_document_revision) ranked
             WHERE r.board_id = ranked.board_id AND r.revision = ranked.revision
               AND ranked.rank > :retain
            """)
        .param("retain", retain)
        .update();
  }
}
