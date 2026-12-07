package com.chalkandtalk.board.internal;

import static com.chalkandtalk.board.internal.BoardDocumentStore.instant;
import static com.chalkandtalk.board.internal.BoardDocumentStore.utc;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Read models of boards. Every query is scoped to the owner and excludes soft-deleted boards. */
@Repository
class BoardQueries {

  private static final RowMapper<BoardView> SUMMARY =
      (rs, row) ->
          new BoardView(
              rs.getObject("id", UUID.class),
              rs.getString("title"),
              instant(rs, "created_at"),
              instant(rs, "updated_at"),
              rs.getLong("revision"),
              null,
              rs.getObject("thumbnail_asset_id", UUID.class));

  private final JdbcClient jdbc;

  BoardQueries(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** One page of the owner's boards, newest {@code updatedAt} first. */
  List<BoardView> list(UUID ownerId, String titleFilter, int page, int size) {
    return jdbc.sql(
            """
            SELECT b.id, b.title, b.created_at, b.updated_at, d.revision, b.thumbnail_asset_id
              FROM board b JOIN board_document d ON d.board_id = b.id
             WHERE b.owner_id = :ownerId AND b.deleted_at IS NULL
               AND (CAST(:pattern AS text) IS NULL OR b.title ILIKE CAST(:pattern AS text) ESCAPE '\\')
             ORDER BY b.updated_at DESC, b.id DESC
             LIMIT :size OFFSET :offset
            """)
        .param("ownerId", ownerId)
        .param("pattern", likePattern(titleFilter))
        .param("size", size)
        .param("offset", (long) page * size)
        .query(SUMMARY)
        .list();
  }

  long count(UUID ownerId, String titleFilter) {
    return jdbc.sql(
            """
            SELECT count(*) FROM board b
             WHERE b.owner_id = :ownerId AND b.deleted_at IS NULL
               AND (CAST(:pattern AS text) IS NULL OR b.title ILIKE CAST(:pattern AS text) ESCAPE '\\')
            """)
        .param("ownerId", ownerId)
        .param("pattern", likePattern(titleFilter))
        .query(Long.class)
        .single();
  }

  /** A single board with its page count, read from the document's {@code pageOrder}. */
  Optional<BoardView> find(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            """
            SELECT b.id, b.title, b.created_at, b.updated_at, d.revision, b.thumbnail_asset_id,
                   jsonb_array_length(d.content -> 'pageOrder') AS page_count
              FROM board b JOIN board_document d ON d.board_id = b.id
             WHERE b.id = :boardId AND b.owner_id = :ownerId AND b.deleted_at IS NULL
            """)
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query((rs, row) ->
            new BoardView(
                rs.getObject("id", UUID.class),
                rs.getString("title"),
                instant(rs, "created_at"),
                instant(rs, "updated_at"),
                rs.getLong("revision"),
                rs.getInt("page_count"),
                rs.getObject("thumbnail_asset_id", UUID.class)))
        .optional();
  }

  /** Marks the board as changed now, without touching its optimistic-lock version. */
  void touch(UUID boardId, Instant now) {
    jdbc.sql("UPDATE board SET updated_at = :now WHERE id = :boardId")
        .param("now", utc(now))
        .param("boardId", boardId)
        .update();
  }

  /** A case-insensitive "contains" pattern with LIKE wildcards in the user's text escaped. */
  static String likePattern(String filter) {
    if (filter == null || filter.isBlank()) {
      return null;
    }
    String escaped = filter.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    return "%" + escaped + "%";
  }
}
