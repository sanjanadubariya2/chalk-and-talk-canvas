package com.chalkandtalk.ai.internal;

import com.chalkandtalk.curriculum.api.LessonContextQuery.LessonContext;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/**
 * Builds the model input from the saved document, the lesson and the conversation history (AI
 * contract section 8). Deterministic and bounded: each section has a character cap, whole items are
 * kept until the next would not fit, and a marker says how many were left out. Element IDs are
 * replaced by local references ({@code e1}, {@code e2}, ...), and nothing outside the listed
 * sources is included (section 8.6).
 *
 * <p>Board and lesson content is untrusted. It goes into the delimited data block, never into the
 * system instructions (section 8.1, rule 5).
 */
final class ContextAssembler {

  static final int BOARD_HEADER_CAP = 500;
  static final int SELECTED_CAP = 8_000;
  static final int REST_OF_PAGE_CAP = 6_000;
  static final int OTHER_PAGES_CAP = 2_000;
  static final int LESSON_CAP = 6_000;
  static final int HISTORY_CAP = 16_000;
  static final int LESSON_NOTES_CAP = 24_000;
  static final int TEXT_ITEM_CAP = 1_000;
  static final int SHAPE_ITEM_CAP = 300;
  static final int OBJECTIVES_CAP = 2_000;
  static final int NOTES_CAP = 3_000;

  private ContextAssembler() {}

  /** The inputs, already authorised and validated by the caller. */
  record Input(
      AiIntent intent,
      String boardTitle,
      JsonNode document,
      String pageId,
      List<String> selectedElementIds,
      LessonContext lesson,
      List<HistoryItem> history,
      String userText,
      Integer questionCount) {}

  /** A previous message, oldest first. {@code complete} is false for FAILED and CANCELLED. */
  record HistoryItem(
      boolean assistant, String text, List<String> proposalSummaries, boolean complete) {}

  /** The assembled model input. */
  record Assembled(String system, String data, List<AiProvider.Turn> history, int characters) {}

  static Assembled assemble(Input input) {
    String system = Instructions.forIntent(input.intent(), input.questionCount());
    StringBuilder data = new StringBuilder();
    section(data, "BOARD", boardHeader(input));
    JsonNode document = input.document();
    if (input.intent() == AiIntent.LESSON_NOTES) {
      section(data, "ALL PAGES", allPages(document));
    } else {
      Set<String> selected = new LinkedHashSet<>(input.selectedElementIds());
      List<JsonNode> onPage = elementsOnPage(document, input.pageId());
      List<JsonNode> selectedElements = new ArrayList<>();
      List<JsonNode> rest = new ArrayList<>();
      for (JsonNode element : onPage) {
        (selected.contains(element.path("id").asString("")) ? selectedElements : rest).add(element);
      }
      int[] counter = {0};
      section(data, "SELECTED ELEMENTS", describe(selectedElements, SELECTED_CAP, counter));
      section(data, "REST OF CURRENT PAGE", describe(rest, REST_OF_PAGE_CAP, counter));
      section(data, "OTHER PAGES", otherPageTitles(document, input.pageId()));
    }
    if (input.lesson() != null) {
      section(data, "LESSON", lesson(input.lesson()));
    }
    List<AiProvider.Turn> history =
        input.intent().includesHistory() ? history(input.history()) : List.of();
    int characters =
        system.length()
            + data.length()
            + input.userText().length()
            + history.stream().mapToInt(t -> t.text().length()).sum();
    return new Assembled(system, data.toString(), history, characters);
  }

  // ---- sections

  private static void section(StringBuilder out, String name, String body) {
    if (body.isEmpty()) {
      return;
    }
    out.append("<<<").append(name).append(">>>\n").append(body);
    if (!body.endsWith("\n")) {
      out.append('\n');
    }
    out.append("<<<END ").append(name).append(">>>\n");
  }

  private static String boardHeader(Input input) {
    JsonNode document = input.document();
    List<String> order = pageOrder(document);
    int position = order.indexOf(input.pageId()) + 1;
    JsonNode page = document.path("pages").path(input.pageId());
    StringBuilder header = new StringBuilder();
    header.append("Board title: ").append(oneLine(input.boardTitle())).append('\n');
    String pageTitle = page.path("title").asString("");
    header
        .append("Current page: ")
        .append(position)
        .append(" of ")
        .append(order.size())
        .append(pageTitle.isBlank() ? "" : " \"" + oneLine(pageTitle) + "\"")
        .append('\n');
    header
        .append("Page background colour: ")
        .append(page.path("background").path("color").asString("#FFFFFF"))
        .append('\n');
    return cut(header.toString(), BOARD_HEADER_CAP);
  }

  private static String otherPageTitles(JsonNode document, String currentPageId) {
    List<String> lines = new ArrayList<>();
    List<String> order = pageOrder(document);
    for (int i = 0; i < order.size(); i++) {
      if (order.get(i).equals(currentPageId)) {
        continue;
      }
      String title = document.path("pages").path(order.get(i)).path("title").asString("");
      lines.add("Page " + (i + 1) + ": " + (title.isBlank() ? "(untitled)" : oneLine(title)));
    }
    return fit(lines, OTHER_PAGES_CAP, "pages");
  }

  /** {@code LESSON_NOTES}: every page's text in page order, sharing one budget (section 8.4). */
  private static String allPages(JsonNode document) {
    List<String> order = pageOrder(document);
    StringBuilder out = new StringBuilder();
    int remaining = LESSON_NOTES_CAP;
    int[] counter = {0};
    for (int i = 0; i < order.size(); i++) {
      int share = remaining / (order.size() - i);
      String title = document.path("pages").path(order.get(i)).path("title").asString("");
      String body =
          "Page "
              + (i + 1)
              + (title.isBlank() ? "" : " \"" + oneLine(title) + "\"")
              + ":\n"
              + describe(elementsOnPage(document, order.get(i)), share, counter);
      body = cut(body, share);
      out.append(body);
      if (!body.endsWith("\n")) {
        out.append('\n');
      }
      remaining -= body.length();
    }
    return out.toString();
  }

  private static String lesson(LessonContext lesson) {
    StringBuilder out = new StringBuilder();
    line(out, "Course", lesson.courseTitle());
    line(out, "Subject", lesson.subject());
    line(out, "Grade level", lesson.gradeLevel());
    line(out, "Unit", lesson.unitTitle());
    line(out, "Lesson", lesson.lessonTitle());
    if (lesson.durationMinutes() != null) {
      out.append("Duration: ").append(lesson.durationMinutes()).append(" minutes\n");
    }
    if (!lesson.objectives().isBlank()) {
      out.append("Objectives:\n").append(cut(lesson.objectives(), OBJECTIVES_CAP)).append('\n');
    }
    if (!lesson.notes().isBlank()) {
      out.append("Notes:\n").append(cut(lesson.notes(), NOTES_CAP)).append('\n');
    }
    if (!lesson.resourceLabels().isEmpty()) {
      out.append("Resources (labels only): ")
          .append(
              String.join(
                  "; ", lesson.resourceLabels().stream().map(ContextAssembler::oneLine).toList()))
          .append('\n');
    }
    return cut(out.toString(), LESSON_CAP);
  }

  private static void line(StringBuilder out, String label, String value) {
    if (value != null && !value.isBlank()) {
      out.append(label).append(": ").append(oneLine(value)).append('\n');
    }
  }

  /** Newest first until the cap, then back in chronological order (section 8.5). */
  private static List<AiProvider.Turn> history(List<HistoryItem> items) {
    List<AiProvider.Turn> kept = new ArrayList<>();
    int used = 0;
    int dropped = 0;
    for (int i = items.size() - 1; i >= 0; i--) {
      HistoryItem item = items.get(i);
      StringBuilder text = new StringBuilder(item.text());
      for (String summary : item.proposalSummaries()) {
        text.append(text.isEmpty() ? "" : "\n")
            .append("[Suggested canvas content: ")
            .append(summary)
            .append(']');
      }
      if (!item.complete()) {
        text.append(text.isEmpty() ? "" : "\n").append("[This answer was not completed.]");
      }
      if (dropped > 0 || used + text.length() > HISTORY_CAP) {
        dropped++;
        continue;
      }
      used += text.length();
      kept.addFirst(new AiProvider.Turn(item.assistant(), text.toString()));
    }
    if (dropped > 0) {
      kept.addFirst(new AiProvider.Turn(false, "[" + dropped + " earlier messages not shown]"));
    }
    return kept;
  }

  // ---- elements

  private static List<String> pageOrder(JsonNode document) {
    List<String> order = new ArrayList<>();
    document.path("pageOrder").forEach(id -> order.add(id.asString("")));
    return order;
  }

  /** The page's elements in reading order: by {@code y}, then {@code x}, then index. */
  static List<JsonNode> elementsOnPage(JsonNode document, String pageId) {
    List<JsonNode> elements = new ArrayList<>();
    for (JsonNode element : document.path("elements").values()) {
      if (pageId.equals(element.path("pageId").asString(null))) {
        elements.add(element);
      }
    }
    elements.sort(
        Comparator.<JsonNode>comparingDouble(e -> e.path("y").asDouble(0))
            .thenComparingDouble(e -> e.path("x").asDouble(0))
            .thenComparing(e -> e.path("index").asString("")));
    return elements;
  }

  /**
   * One line per element with a local reference; ink is summarised once; groups are not listed.
   * {@code counter} numbers references across sections.
   */
  private static String describe(List<JsonNode> elements, int cap, int[] counter) {
    List<String> lines = new ArrayList<>();
    int strokes = 0;
    for (JsonNode element : elements) {
      String type = element.path("type").asString("");
      if (type.equals("stroke")) {
        strokes++;
        continue;
      }
      if (type.equals("group")) {
        continue;
      }
      lines.add("e" + (++counter[0]) + " " + describeElement(element));
    }
    if (strokes > 0) {
      lines.add(
          "[ink] " + strokes + " freehand stroke" + (strokes == 1 ? "" : "s") + " (not readable)");
    }
    return fit(lines, cap, "elements");
  }

  static String describeElement(JsonNode element) {
    return switch (element.path("type").asString("")) {
      case "text" -> "[text] \"" + cut(richText(element.path("text")), TEXT_ITEM_CAP) + "\"";
      case "shape" -> {
        String kind = element.path("shape").asString("rectangle");
        String label = richText(element.path("label"));
        yield cut(
            "[" + kind + "]" + (label.isBlank() ? "" : " label \"" + label + "\""), SHAPE_ITEM_CAP);
      }
      case "line" -> {
        boolean arrow =
            !element.path("startArrow").asString("none").equals("none")
                || !element.path("endArrow").asString("none").equals("none");
        yield arrow ? "[arrow]" : "[line]";
      }
      case "image" -> "[image]";
      case "custom" -> {
        String customType = element.path("customType").asString("");
        if (customType.equals("curriculum/pdf-page")) {
          yield "[pdf page " + element.path("data").path("pageNumber").asString("?") + "]";
        }
        yield "[" + oneLine(cut(customType, 100)) + "]";
      }
      default -> "[" + oneLine(cut(element.path("type").asString("element"), 50)) + "]";
    };
  }

  /** The plain text of a RichText value: runs concatenated, paragraphs joined by newline. */
  static String richText(JsonNode richText) {
    List<String> paragraphs = new ArrayList<>();
    for (JsonNode paragraph : richText.path("paragraphs")) {
      StringBuilder text = new StringBuilder();
      for (JsonNode run : paragraph.path("runs")) {
        text.append(run.path("text").asString(""));
      }
      paragraphs.add(text.toString());
    }
    return Text.stripControl(String.join("\n", paragraphs));
  }

  // ---- truncation

  /** Keeps whole lines until the next would exceed {@code cap}, then appends a marker. */
  static String fit(List<String> lines, int cap, String noun) {
    StringBuilder out = new StringBuilder();
    for (int i = 0; i < lines.size(); i++) {
      String line = lines.get(i) + "\n";
      int remaining = lines.size() - i;
      String marker = "[" + remaining + " more " + noun + " not shown]\n";
      // Reserve room for the marker unless this is the last line.
      int reserve = i == lines.size() - 1 ? 0 : marker.length();
      if (out.length() + line.length() + reserve > cap) {
        if (out.length() + marker.length() <= cap) {
          out.append(marker);
        }
        break;
      }
      out.append(line);
    }
    return out.toString();
  }

  /** Cuts {@code text} to at most {@code cap} characters at a word boundary, ending with "…". */
  static String cut(String text, int cap) {
    if (text.length() <= cap) {
      return text;
    }
    int end = cap - 1;
    if (Character.isLowSurrogate(text.charAt(end))) {
      end--;
    }
    int space = text.lastIndexOf(' ', end);
    if (space > cap / 2) {
      end = space;
    }
    return text.substring(0, end).stripTrailing() + "…";
  }

  private static String oneLine(String text) {
    return Text.stripControl(text).replace('\n', ' ').replace('\t', ' ');
  }
}
