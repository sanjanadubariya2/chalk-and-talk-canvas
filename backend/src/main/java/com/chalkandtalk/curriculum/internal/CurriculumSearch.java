package com.chalkandtalk.curriculum.internal;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.PageResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Searches the caller's own curriculum (API contract section 7, "Curriculum search", CR-A5-12).
 *
 * <ul>
 *   <li>The query is trimmed and must be 2 to 200 characters. It is split into words on white
 *       space; an item matches when every word occurs, case-insensitively, in at least one of its
 *       own searchable fields.
 *   <li>Searched fields: course {@code title} and {@code description}; unit {@code title}; lesson
 *       {@code title}, {@code objectives} and {@code notes}; lesson-resource {@code label}. Only
 *       rows under the owner's non-deleted courses are searched, and resources whose asset is
 *       deleted are left out. PDF text is not searched.
 *   <li>{@code match.field} is the first field, in that order, that contains every word (else the
 *       first that contains any). {@code excerpt} is that field as plain text with white space
 *       collapsed, at most 200 UTF-16 characters, cut around the first matching word with {@code …}
 *       marking a cut.
 *   <li>Order: title matches first (a resource's label is its title), then the rest; within each
 *       group, by course title and then the course's own order (course, then each unit, its lessons
 *       and each lesson's resources by position).
 * </ul>
 *
 * <p>Words are bound as {@code ILIKE} parameters with {@code %}, {@code _} and {@code \} escaped,
 * so user input never becomes SQL or a wildcard. A teacher's curriculum is small, so the search
 * scans the owner's rows without a text index.
 */
@Service
public class CurriculumSearch {

  public static final int MIN_QUERY_LENGTH = 2;
  public static final int MAX_QUERY_LENGTH = 200;
  public static final int MAX_PAGE_SIZE = 50;
  public static final int MAX_EXCERPT_LENGTH = 200;

  /** How much text, at most, is kept before the first matching word in a cut excerpt. */
  private static final int CONTEXT_BEFORE = 60;

  private static final Pattern WHITE_SPACE = Pattern.compile("\\s+");
  private static final String ELLIPSIS = "…";

  /** A search hit (the contract's {@code CurriculumSearchHit}). */
  public record Hit(
      String kind,
      UUID id,
      String title,
      String field,
      String excerpt,
      Ref course,
      Ref unit,
      LessonRef lesson,
      UUID assetId) {}

  /** A course or unit reference. */
  public record Ref(UUID id, String title) {}

  /** A lesson reference with its linked board. */
  public record LessonRef(UUID id, String title, UUID boardId) {}

  private final JdbcClient jdbc;

  CurriculumSearch(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Transactional(readOnly = true)
  public PageResponse<Hit> search(UUID ownerId, String query, int page, int size) {
    List<String> words = words(query);
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("ownerId", ownerId);
    for (int i = 0; i < words.size(); i++) {
      params.put("w" + i, "%" + escapeLike(words.get(i)) + "%");
    }
    String hits = hitsSql(words.size());
    long total =
        jdbc.sql("SELECT count(*) FROM (" + hits + ") h").params(params).query(Long.class).single();
    List<Pattern> patterns = words.stream().map(CurriculumSearch::pattern).toList();
    List<Hit> items =
        jdbc.sql(
                "SELECT * FROM ("
                    + hits
                    + ") h ORDER BY h.title_match DESC, lower(h.course_title), h.course_id,"
                    + " h.unit_position NULLS FIRST, h.unit_id NULLS FIRST,"
                    + " h.lesson_position NULLS FIRST, h.lesson_id NULLS FIRST, h.kind_order,"
                    + " h.resource_position NULLS FIRST, h.id"
                    + " LIMIT :limit OFFSET :offset")
            .params(params)
            .param("limit", size)
            .param("offset", (long) page * size)
            .query((rs, row) -> hit(rs, patterns))
            .list();
    return new PageResponse<>(items, page, size, total);
  }

  /** The distinct words of a valid query, or {@code 400 VALIDATION_FAILED} for field {@code q}. */
  static List<String> words(String query) {
    String trimmed = query == null ? "" : query.strip();
    if (trimmed.length() < MIN_QUERY_LENGTH || trimmed.length() > MAX_QUERY_LENGTH) {
      String message =
          "must be " + MIN_QUERY_LENGTH + " to " + MAX_QUERY_LENGTH + " characters after trimming";
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          "q " + message + ".",
          Map.of("errors", List.of(Map.of("field", "q", "message", message))));
    }
    return List.copyOf(new LinkedHashSet<>(List.of(WHITE_SPACE.split(trimmed))));
  }

  /** Escapes {@code ILIKE} wildcards and the escape character itself ({@code ESCAPE '\'}). */
  static String escapeLike(String word) {
    return word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
  }

  // ---- SQL

  private static final String NO_UUID = "NULL::uuid";
  private static final String NO_TEXT = "NULL::text";
  private static final String NO_INT = "NULL::int";

  private static String hitsSql(int wordCount) {
    String courseScope = " c.owner_id = :ownerId AND c.deleted_at IS NULL";
    return String.join(
        " UNION ALL ",
        select(
                "course",
                0,
                "c.id",
                "c.title",
                NO_UUID,
                NO_TEXT,
                NO_INT,
                NO_UUID,
                NO_TEXT,
                NO_INT,
                NO_UUID,
                NO_UUID,
                NO_INT,
                "c.description",
                NO_TEXT,
                NO_TEXT,
                "c.title",
                wordCount)
            + " FROM course c WHERE"
            + courseScope
            + " AND "
            + allWords(wordCount, "c.title", "c.description"),
        select(
                "unit",
                1,
                "u.id",
                "u.title",
                "u.id",
                "u.title",
                "u.position",
                NO_UUID,
                NO_TEXT,
                NO_INT,
                NO_UUID,
                NO_UUID,
                NO_INT,
                NO_TEXT,
                NO_TEXT,
                NO_TEXT,
                "u.title",
                wordCount)
            + " FROM course_unit u JOIN course c ON c.id = u.course_id WHERE"
            + courseScope
            + " AND "
            + allWords(wordCount, "u.title"),
        select(
                "lesson",
                2,
                "l.id",
                "l.title",
                "u.id",
                "u.title",
                "u.position",
                "l.id",
                "l.title",
                "l.position",
                "l.board_id",
                NO_UUID,
                NO_INT,
                NO_TEXT,
                "l.objectives",
                "l.notes",
                "l.title",
                wordCount)
            + " FROM lesson l JOIN course_unit u ON u.id = l.unit_id"
            + " JOIN course c ON c.id = u.course_id WHERE"
            + courseScope
            + " AND "
            + allWords(wordCount, "l.title", "l.objectives", "l.notes"),
        select(
                "resource",
                3,
                "r.id",
                "r.label",
                "u.id",
                "u.title",
                "u.position",
                "l.id",
                "l.title",
                "l.position",
                "l.board_id",
                "r.asset_id",
                "r.position",
                NO_TEXT,
                NO_TEXT,
                NO_TEXT,
                "r.label",
                wordCount)
            + " FROM lesson_resource r JOIN lesson l ON l.id = r.lesson_id"
            + " JOIN course_unit u ON u.id = l.unit_id JOIN course c ON c.id = u.course_id"
            + " JOIN asset a ON a.id = r.asset_id WHERE"
            + courseScope
            + " AND a.status <> 'DELETED' AND "
            + allWords(wordCount, "r.label"));
  }

  private static String select(
      String kind,
      int kindOrder,
      String id,
      String title,
      String unitId,
      String unitTitle,
      String unitPosition,
      String lessonId,
      String lessonTitle,
      String lessonPosition,
      String boardId,
      String assetId,
      String resourcePosition,
      String description,
      String objectives,
      String notes,
      String titleColumn,
      int wordCount) {
    return "SELECT '"
        + kind
        + "'::text AS kind, "
        + kindOrder
        + " AS kind_order, "
        + id
        + " AS id, "
        + title
        + "::text AS title, c.id AS course_id, c.title::text AS course_title, "
        + unitId
        + " AS unit_id, "
        + unitTitle
        + "::text AS unit_title, "
        + unitPosition
        + " AS unit_position, "
        + lessonId
        + " AS lesson_id, "
        + lessonTitle
        + "::text AS lesson_title, "
        + lessonPosition
        + " AS lesson_position, "
        + boardId
        + " AS board_id, "
        + assetId
        + " AS asset_id, "
        + resourcePosition
        + " AS resource_position, "
        + description
        + " AS description, "
        + objectives
        + " AS objectives, "
        + notes
        + " AS notes, "
        + allWords(wordCount, titleColumn)
        + " AS title_match";
  }

  /** Every word occurs in at least one of {@code columns}. */
  private static String allWords(int wordCount, String... columns) {
    List<String> perWord = new ArrayList<>();
    for (int i = 0; i < wordCount; i++) {
      List<String> anyColumn = new ArrayList<>();
      for (String column : columns) {
        anyColumn.add(column + " ILIKE :w" + i + " ESCAPE '\\'");
      }
      perWord.add("(" + String.join(" OR ", anyColumn) + ")");
    }
    return "(" + String.join(" AND ", perWord) + ")";
  }

  // ---- hits

  private static Hit hit(ResultSet rs, List<Pattern> words) throws SQLException {
    String kind = rs.getString("kind");
    String title = rs.getString("title");
    Map<String, String> fields = new LinkedHashMap<>();
    switch (kind) {
      case "course" -> {
        fields.put("title", title);
        fields.put("description", rs.getString("description"));
      }
      case "unit" -> fields.put("title", title);
      case "lesson" -> {
        fields.put("title", title);
        fields.put("objectives", rs.getString("objectives"));
        fields.put("notes", rs.getString("notes"));
      }
      default -> fields.put("label", title);
    }
    String field = matchedField(fields, words);
    UUID unitId = rs.getObject("unit_id", UUID.class);
    UUID lessonId = rs.getObject("lesson_id", UUID.class);
    return new Hit(
        kind,
        rs.getObject("id", UUID.class),
        title,
        field,
        excerpt(fields.get(field), words),
        new Ref(rs.getObject("course_id", UUID.class), rs.getString("course_title")),
        unitId == null ? null : new Ref(unitId, rs.getString("unit_title")),
        lessonId == null
            ? null
            : new LessonRef(
                lessonId, rs.getString("lesson_title"), rs.getObject("board_id", UUID.class)),
        rs.getObject("asset_id", UUID.class));
  }

  /** The first field holding every word, else the first holding any, else the first field. */
  static String matchedField(Map<String, String> fields, List<Pattern> words) {
    for (Map.Entry<String, String> field : fields.entrySet()) {
      if (words.stream().allMatch(word -> word.matcher(field.getValue()).find())) {
        return field.getKey();
      }
    }
    for (Map.Entry<String, String> field : fields.entrySet()) {
      if (words.stream().anyMatch(word -> word.matcher(field.getValue()).find())) {
        return field.getKey();
      }
    }
    return fields.keySet().iterator().next();
  }

  /**
   * The field as plain text with white space collapsed, at most {@link #MAX_EXCERPT_LENGTH} UTF-16
   * characters. A longer text is cut around the first matching word, and each cut is marked with an
   * ellipsis; a surrogate pair is never split.
   */
  static String excerpt(String text, List<Pattern> words) {
    String clean = WHITE_SPACE.matcher(text).replaceAll(" ").strip();
    if (clean.length() <= MAX_EXCERPT_LENGTH) {
      return clean;
    }
    int at = clean.length();
    for (Pattern word : words) {
      var matcher = word.matcher(clean);
      if (matcher.find()) {
        at = Math.min(at, matcher.start());
      }
    }
    if (at == clean.length()) {
      at = 0;
    }
    int budget = MAX_EXCERPT_LENGTH - 2 * ELLIPSIS.length();
    int start = Math.min(Math.max(0, at - CONTEXT_BEFORE), clean.length() - budget);
    int end = Math.min(clean.length(), start + budget);
    if (start > 0 && Character.isLowSurrogate(clean.charAt(start))) {
      start++;
    }
    if (end < clean.length() && Character.isHighSurrogate(clean.charAt(end - 1))) {
      end--;
    }
    return (start > 0 ? ELLIPSIS : "")
        + clean.substring(start, end).strip()
        + (end < clean.length() ? ELLIPSIS : "");
  }

  private static Pattern pattern(String word) {
    return Pattern.compile(Pattern.quote(word), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
  }
}
