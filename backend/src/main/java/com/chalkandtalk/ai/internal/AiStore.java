package com.chalkandtalk.ai.internal;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Persistence of conversations, messages and daily usage (AI contract section 12). Every
 * conversation query is scoped to the owner. JSON columns are passed as text and cast in SQL.
 */
@Repository
class AiStore {

  private static final String CONVERSATION_COLUMNS =
      "c.id, c.owner_id, c.board_id, c.lesson_id, c.title, c.title_is_default, c.created_at,"
          + " c.updated_at,"
          + " (SELECT count(*) FROM ai_message m WHERE m.conversation_id = c.id) AS message_count";

  private static final RowMapper<ConversationRow> CONVERSATION =
      (rs, row) ->
          new ConversationRow(
              rs.getObject("id", UUID.class),
              rs.getObject("owner_id", UUID.class),
              rs.getObject("board_id", UUID.class),
              rs.getObject("lesson_id", UUID.class),
              rs.getString("title"),
              rs.getBoolean("title_is_default"),
              instant(rs, "created_at"),
              instant(rs, "updated_at"),
              rs.getInt("message_count"));

  private static final RowMapper<MessageRow> MESSAGE =
      (rs, row) ->
          new MessageRow(
              rs.getObject("id", UUID.class),
              rs.getString("role"),
              rs.getString("status"),
              rs.getString("intent"),
              rs.getString("context"),
              rs.getString("content"),
              rs.getString("error_code"),
              (Integer) rs.getObject("input_tokens"),
              (Integer) rs.getObject("output_tokens"),
              instant(rs, "created_at"));

  private final JdbcClient jdbc;

  AiStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  record ConversationRow(
      UUID id,
      UUID ownerId,
      UUID boardId,
      UUID lessonId,
      String title,
      boolean titleIsDefault,
      Instant createdAt,
      Instant updatedAt,
      int messageCount) {}

  record MessageRow(
      UUID id,
      String role,
      String status,
      String intent,
      String contextJson,
      String contentJson,
      String errorCode,
      Integer inputTokens,
      Integer outputTokens,
      Instant createdAt) {}

  // ---- conversations

  /**
   * @param title the teacher's title, or {@code null} for the default, which the first message
   *     replaces
   */
  void insertConversation(
      UUID id, UUID ownerId, UUID boardId, UUID lessonId, String title, Instant now) {
    jdbc.sql(
            """
            INSERT INTO ai_conversation
                   (id, owner_id, board_id, lesson_id, title, title_is_default, created_at, updated_at)
            VALUES (:id, :ownerId, :boardId, :lessonId, :title, :isDefault, :now, :now)
            """)
        .param("id", id)
        .param("ownerId", ownerId)
        .param("boardId", boardId)
        .param("lessonId", lessonId)
        .param("title", title == null ? Text.DEFAULT_TITLE : title)
        .param("isDefault", title == null)
        .param("now", utc(now))
        .update();
  }

  Optional<ConversationRow> find(UUID id, UUID ownerId) {
    return jdbc.sql(
            "SELECT "
                + CONVERSATION_COLUMNS
                + " FROM ai_conversation c"
                + " WHERE c.id = :id AND c.owner_id = :ownerId")
        .param("id", id)
        .param("ownerId", ownerId)
        .query(CONVERSATION)
        .optional();
  }

  /** Locks the owner's conversation row, serialising message posts and deletion. */
  Optional<ConversationRow> lock(UUID id, UUID ownerId) {
    return jdbc.sql(
            "SELECT "
                + CONVERSATION_COLUMNS
                + " FROM ai_conversation c"
                + " WHERE c.id = :id AND c.owner_id = :ownerId FOR UPDATE OF c")
        .param("id", id)
        .param("ownerId", ownerId)
        .query(CONVERSATION)
        .optional();
  }

  List<ConversationRow> list(UUID ownerId, UUID boardId, int page, int size) {
    return jdbc.sql(
            "SELECT "
                + CONVERSATION_COLUMNS
                + " FROM ai_conversation c"
                + " WHERE c.owner_id = :ownerId"
                + " AND (CAST(:boardId AS uuid) IS NULL OR c.board_id = CAST(:boardId AS uuid))"
                + " ORDER BY c.updated_at DESC, c.id DESC LIMIT :size OFFSET :offset")
        .param("ownerId", ownerId)
        .param("boardId", boardId)
        .param("size", size)
        .param("offset", (long) page * size)
        .query(CONVERSATION)
        .list();
  }

  long count(UUID ownerId, UUID boardId) {
    return jdbc.sql(
            "SELECT count(*) FROM ai_conversation c WHERE c.owner_id = :ownerId"
                + " AND (CAST(:boardId AS uuid) IS NULL OR c.board_id = CAST(:boardId AS uuid))")
        .param("ownerId", ownerId)
        .param("boardId", boardId)
        .query(Long.class)
        .single();
  }

  void touch(UUID id, String title, Instant now) {
    jdbc.sql(
            "UPDATE ai_conversation SET updated_at = :now, title = :title, title_is_default = false"
                + " WHERE id = :id")
        .param("now", utc(now))
        .param("title", title)
        .param("id", id)
        .update();
  }

  void touch(UUID id, Instant now) {
    jdbc.sql("UPDATE ai_conversation SET updated_at = GREATEST(updated_at, :now) WHERE id = :id")
        .param("now", utc(now))
        .param("id", id)
        .update();
  }

  /** Hard-deletes the conversation; its messages cascade. Usage rows are kept (CR-A6-7). */
  void delete(UUID id) {
    jdbc.sql("DELETE FROM ai_conversation WHERE id = :id").param("id", id).update();
  }

  /** Detaches the owner's conversations from a deleted board (contract section 12.3). */
  int detachBoard(UUID boardId, UUID ownerId) {
    return jdbc.sql(
            "UPDATE ai_conversation SET board_id = NULL"
                + " WHERE board_id = :boardId AND owner_id = :ownerId")
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .update();
  }

  /** Purges conversations last updated before {@code cutoff} (optional retention, section 4.5). */
  int purgeUpdatedBefore(Instant cutoff) {
    return jdbc.sql(
            """
            DELETE FROM ai_conversation c
             WHERE c.updated_at < :cutoff
               AND NOT EXISTS (SELECT 1 FROM ai_message m
                                WHERE m.conversation_id = c.id AND m.status = 'STREAMING')
            """)
        .param("cutoff", utc(cutoff))
        .update();
  }

  // ---- messages

  boolean hasStreaming(UUID conversationId) {
    return jdbc.sql(
            "SELECT EXISTS (SELECT 1 FROM ai_message"
                + " WHERE conversation_id = :id AND status = 'STREAMING')")
        .param("id", conversationId)
        .query(Boolean.class)
        .single();
  }

  void insertUserMessage(
      UUID id,
      UUID conversationId,
      String intent,
      String contextJson,
      String contentJson,
      Instant createdAt) {
    jdbc.sql(
            """
            INSERT INTO ai_message (id, conversation_id, role, status, intent, context, content, created_at)
            VALUES (:id, :conversationId, 'USER', 'COMPLETE', :intent, CAST(:context AS jsonb),
                    CAST(:content AS jsonb), :createdAt)
            """)
        .param("id", id)
        .param("conversationId", conversationId)
        .param("intent", intent)
        .param("context", contextJson)
        .param("content", contentJson)
        .param("createdAt", utc(createdAt))
        .update();
  }

  /**
   * Inserts the STREAMING assistant message; the partial unique index allows one per conversation.
   */
  void insertStreamingMessage(
      UUID id,
      UUID conversationId,
      String provider,
      String model,
      long contextRevision,
      Instant createdAt) {
    jdbc.sql(
            """
            INSERT INTO ai_message (id, conversation_id, role, status, content, provider, model,
                                    context_revision, created_at)
            VALUES (:id, :conversationId, 'ASSISTANT', 'STREAMING', '[]'::jsonb, :provider, :model,
                    :contextRevision, :createdAt)
            """)
        .param("id", id)
        .param("conversationId", conversationId)
        .param("provider", provider)
        .param("model", model)
        .param("contextRevision", contextRevision)
        .param("createdAt", utc(createdAt))
        .update();
  }

  /**
   * Ends a STREAMING message. Conditional on the status, so a message the stale-stream cleanup
   * already failed is left alone.
   *
   * @return whether the message was still streaming
   */
  boolean finish(
      UUID id,
      String status,
      String contentJson,
      String errorCode,
      String finishReason,
      long inputTokens,
      long outputTokens) {
    return jdbc.sql(
                """
                UPDATE ai_message
                   SET status = :status, content = CAST(:content AS jsonb), error_code = :errorCode,
                       finish_reason = :finishReason, input_tokens = :inputTokens,
                       output_tokens = :outputTokens
                 WHERE id = :id AND status = 'STREAMING'
                """)
            .param("status", status)
            .param("content", contentJson)
            .param("errorCode", errorCode)
            .param("finishReason", finishReason)
            .param("inputTokens", (int) Math.min(Integer.MAX_VALUE, inputTokens))
            .param("outputTokens", (int) Math.min(Integer.MAX_VALUE, outputTokens))
            .param("id", id)
            .update()
        == 1;
  }

  List<MessageRow> messages(UUID conversationId) {
    return jdbc.sql(
            """
            SELECT id, role, status, intent, context::text AS context, content::text AS content,
                   error_code, input_tokens, output_tokens, created_at
              FROM ai_message WHERE conversation_id = :id
             ORDER BY created_at, role DESC, id
            """)
        .param("id", conversationId)
        .query(MESSAGE)
        .list();
  }

  /**
   * Marks STREAMING messages created before {@code cutoff} as FAILED (contract section 6.1: after a
   * crash nothing finishes them). Idempotent.
   */
  int failStaleStreams(Instant cutoff) {
    return jdbc.sql(
            """
            UPDATE ai_message SET status = 'FAILED', error_code = 'INTERNAL_ERROR'
             WHERE status = 'STREAMING' AND created_at < :cutoff
            """)
        .param("cutoff", utc(cutoff))
        .update();
  }

  // ---- usage

  /** Adds one reply's tokens to the owner's row for {@code day} (contract section 11.3). */
  void addUsage(UUID ownerId, LocalDate day, long inputTokens, long outputTokens) {
    jdbc.sql(
            """
            INSERT INTO ai_usage_daily (owner_id, usage_date, input_tokens, output_tokens, request_count)
            VALUES (:ownerId, :day, :input, :output, 1)
            ON CONFLICT (owner_id, usage_date) DO UPDATE
               SET input_tokens = ai_usage_daily.input_tokens + EXCLUDED.input_tokens,
                   output_tokens = ai_usage_daily.output_tokens + EXCLUDED.output_tokens,
                   request_count = ai_usage_daily.request_count + 1
            """)
        .param("ownerId", ownerId)
        .param("day", day)
        .param("input", inputTokens)
        .param("output", outputTokens)
        .update();
  }

  long usedTokens(UUID ownerId, LocalDate day) {
    return jdbc.sql(
            "SELECT coalesce(sum(input_tokens + output_tokens), 0) FROM ai_usage_daily"
                + " WHERE owner_id = :ownerId AND usage_date = :day")
        .param("ownerId", ownerId)
        .param("day", day)
        .query(Long.class)
        .single();
  }

  long serviceUsedTokens(LocalDate day) {
    return jdbc.sql(
            "SELECT coalesce(sum(input_tokens + output_tokens), 0) FROM ai_usage_daily"
                + " WHERE usage_date = :day")
        .param("day", day)
        .query(Long.class)
        .single();
  }

  private static Instant instant(ResultSet rs, String column) throws SQLException {
    Timestamp value = rs.getTimestamp(column);
    return value == null ? null : value.toInstant();
  }

  private static OffsetDateTime utc(Instant instant) {
    return instant.atOffset(ZoneOffset.UTC);
  }
}
