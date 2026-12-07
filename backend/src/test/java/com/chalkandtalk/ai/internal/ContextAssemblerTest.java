package com.chalkandtalk.ai.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.curriculum.api.LessonContextQuery.LessonContext;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Context assembly (AI contract section 8): extraction, reading order, caps and markers. */
class ContextAssemblerTest {

  static final JsonMapper JSON = JsonMapper.builder().build();
  static final String P1 = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02";
  static final String P2 = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e03";

  @Test
  void describesEachElementTypeWithoutIdsInReadingOrder() {
    ObjectNode doc = document();
    text(doc, "t2", P1, 10, 200, "Second line");
    text(doc, "t1", P1, 500, 100, "First line");
    element(doc, "s1", P1, 0, 300, "shape").put("shape", "ellipse");
    ObjectNode arrow = element(doc, "l1", P1, 0, 400, "line");
    arrow.put("startArrow", "none").put("endArrow", "arrow");
    element(doc, "k1", P1, 0, 500, "stroke");
    element(doc, "k2", P1, 0, 510, "stroke");
    element(doc, "i1", P1, 0, 600, "image").put("assetId", "secret-asset");
    ObjectNode pdf = element(doc, "c1", P1, 0, 700, "custom");
    pdf.put("customType", "curriculum/pdf-page");
    pdf.putObject("data").put("pageNumber", 3).put("assetId", "secret-asset");

    ContextAssembler.Assembled assembled =
        assemble(doc, List.of("t2"), AiIntent.EXPLAIN, List.of());

    assertThat(assembled.data())
        .contains("<<<SELECTED ELEMENTS>>>\ne1 [text] \"Second line\"\n<<<END SELECTED ELEMENTS>>>")
        .contains(
            "e2 [text] \"First line\"\n"
                + "e3 [ellipse]\n"
                + "e4 [arrow]\n"
                + "e5 [image]\n"
                + "e6 [pdf page 3]\n"
                + "[ink] 2 freehand strokes (not readable)\n")
        .contains(
            "Board title: Fractions", "Current page: 1 of 2", "Page background colour: #1F3B2D")
        .contains("Page 2: Second page")
        .doesNotContain("t1", "t2", "secret-asset", P1);
    assertThat(assembled.system()).doesNotContain("Fractions", "First line");
  }

  @Test
  void capsSectionsWithAMarker() {
    ObjectNode doc = document();
    for (int i = 0; i < 400; i++) {
      text(doc, "t" + i, P1, 0, i, "Line " + i + " " + "x".repeat(40));
    }
    String data = assemble(doc, List.of(), AiIntent.EXPLAIN, List.of()).data();
    String rest =
        data.substring(data.indexOf("<<<REST OF CURRENT PAGE>>>"), data.indexOf("<<<END REST"));
    assertThat(rest.length()).isLessThanOrEqualTo(ContextAssembler.REST_OF_PAGE_CAP + 40);
    assertThat(rest).containsPattern("\\[\\d+ more elements not shown]");
  }

  @Test
  void cutsLongTextAtAWordBoundary() {
    String cut = ContextAssembler.cut("word ".repeat(400), 1000);
    assertThat(cut.length()).isLessThanOrEqualTo(1000);
    assertThat(cut).endsWith("word…");
  }

  @Test
  void lessonNotesReadsEveryPageAndNoHistory() {
    ObjectNode doc = document();
    text(doc, "a", P1, 0, 0, "On page one");
    text(doc, "b", P2, 0, 0, "On page two");
    ContextAssembler.Assembled assembled =
        assemble(
            doc,
            List.of(),
            AiIntent.LESSON_NOTES,
            List.of(new ContextAssembler.HistoryItem(false, "old", List.of(), true)));
    assertThat(assembled.data()).contains("<<<ALL PAGES>>>", "On page one", "On page two");
    assertThat(assembled.data()).doesNotContain("<<<SELECTED ELEMENTS>>>");
    assertThat(assembled.history()).isEmpty();
  }

  @Test
  void historyKeepsTheNewestWithinTheCapAndMarksTheRest() {
    List<ContextAssembler.HistoryItem> items = new ArrayList<>();
    for (int i = 0; i < 10; i++) {
      items.add(
          new ContextAssembler.HistoryItem(
              i % 2 == 1, i + ":" + "y".repeat(3000), List.of(), true));
    }
    items.add(new ContextAssembler.HistoryItem(true, "partial", List.of("Worked example"), false));
    List<AiProvider.Turn> history =
        assemble(document(), List.of(), AiIntent.GENERAL, items).history();

    assertThat(history.getFirst().text()).matches("\\[\\d+ earlier messages not shown]");
    assertThat(history.getLast().text())
        .isEqualTo(
            "partial\n[Suggested canvas content: Worked example]\n[This answer was not completed.]");
    assertThat(history.stream().skip(1).mapToInt(t -> t.text().length()).sum())
        .isLessThanOrEqualTo(ContextAssembler.HISTORY_CAP);
  }

  @Test
  void includesTheLessonWithLabelsOnly() {
    LessonContext lesson =
        new LessonContext(
            "Maths",
            "Mathematics",
            "Year 6",
            "Fractions",
            "Adding",
            45,
            "Add fractions",
            "",
            List.of("Worksheet A"));
    String data =
        ContextAssembler.assemble(
                new ContextAssembler.Input(
                    AiIntent.EXPLAIN,
                    "Fractions",
                    document(),
                    P1,
                    List.of(),
                    lesson,
                    List.of(),
                    "Hi",
                    null))
            .data();
    assertThat(data)
        .contains(
            "Course: Maths",
            "Grade level: Year 6",
            "Duration: 45 minutes",
            "Objectives:\nAdd fractions")
        .contains("Resources (labels only): Worksheet A");
  }

  @Test
  void titlesComeFromTheFirstMessage() {
    assertThat(Text.titleFrom("  Explain   fractions\nplease "))
        .isEqualTo("Explain fractions please");
    assertThat(Text.titleFrom("word ".repeat(30))).hasSizeLessThanOrEqualTo(80).doesNotEndWith(" ");
    assertThat(Text.stripControl("a\u0000b\r\nc\u0007")).isEqualTo("ab\nc");
  }

  // ---- fixtures

  private static ContextAssembler.Assembled assemble(
      JsonNode doc,
      List<String> selected,
      AiIntent intent,
      List<ContextAssembler.HistoryItem> history) {
    return ContextAssembler.assemble(
        new ContextAssembler.Input(
            intent, "Fractions", doc, P1, selected, null, history, "Hi", null));
  }

  private static ObjectNode document() {
    ObjectNode doc = JSON.createObjectNode();
    doc.putArray("pageOrder").add(P1).add(P2);
    ObjectNode pages = doc.putObject("pages");
    pages
        .putObject(P1)
        .put("id", P1)
        .put("title", "")
        .putObject("background")
        .put("color", "#1F3B2D");
    pages
        .putObject(P2)
        .put("id", P2)
        .put("title", "Second page")
        .putObject("background")
        .put("color", "#FFFFFF");
    doc.putObject("elements");
    return doc;
  }

  private static ObjectNode element(
      ObjectNode doc, String id, String page, double x, double y, String type) {
    ObjectNode element = ((ObjectNode) doc.get("elements")).putObject(id);
    element
        .put("id", id)
        .put("type", type)
        .put("pageId", page)
        .put("x", x)
        .put("y", y)
        .put("index", "a0");
    return element;
  }

  private static void text(
      ObjectNode doc, String id, String page, double x, double y, String text) {
    element(doc, id, page, x, y, "text")
        .putObject("text")
        .putArray("paragraphs")
        .addObject()
        .putArray("runs")
        .addObject()
        .put("text", text);
  }
}
