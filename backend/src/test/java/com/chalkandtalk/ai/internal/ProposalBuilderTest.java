package com.chalkandtalk.ai.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.board.api.CanvasDocumentCheck;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Layout and validation of AI proposals (AI contract section 7.3). The document check is replaced
 * by a recorder here; {@code AiConversationTest} runs the real canvas validation.
 */
class ProposalBuilderTest {

  static final JsonMapper JSON = JsonMapper.builder().build();
  static final UUID BOARD = UUID.fromString("0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01");
  static final String PAGE = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02";
  static final String EXISTING = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11";

  final AtomicReference<JsonNode> checked = new AtomicReference<>();
  final List<String> violations = new ArrayList<>();
  final CanvasDocumentCheck check =
      (document, boardId) -> {
        checked.set(document);
        return violations;
      };
  final ProposalBuilder builder = new ProposalBuilder(check, Clock.systemUTC());

  static final String WORKED =
      """
      {"summary":"Worked example:\\n 3/4 + 1/8","items":[
        {"kind":"heading","text":"3/4 + 1/8"},
        {"kind":"step","text":"Find a common denominator: 8."},
        {"kind":"step","text":"6/8 + 1/8 = 7/8","highlight":true}]}
      """;

  @Test
  void aWorkedExampleBecomesInsertsOfTextAndAHighlightBox() {
    ProposalBuilder.Outcome outcome =
        builder.build(target(AiIntent.WORKED_EXAMPLE, document("#1F3A2E", true), null), WORKED);

    assertThat(outcome.rejection()).isNull();
    ObjectNode proposal = outcome.proposal();
    assertThat(proposal.get("summary").asString()).isEqualTo("Worked example: 3/4 + 1/8");
    assertThat(proposal.get("boardId").asString()).isEqualTo(BOARD.toString());
    assertThat(proposal.get("pageId").asString()).isEqualTo(PAGE);
    assertThat(proposal.get("baseRevision").asLong()).isEqualTo(37);
    List<JsonNode> elements = elements(proposal);
    assertThat(elements)
        .extracting(e -> e.get("type").asString())
        .containsExactly("text", "text", "text", "shape");
    assertThat(elements)
        .extracting(e -> e.get("index").asString())
        .containsExactly("a1", "a2", "a3", "a4");

    JsonNode heading = elements.get(0);
    assertThat(heading.get("fontSize").asDouble()).isEqualTo(32);
    assertThat(heading.at("/text/paragraphs/0/runs/0/bold").asBoolean()).isTrue();
    JsonNode step = elements.get(1);
    assertThat(step.at("/text/paragraphs/0/runs/0/text").asString()).isEqualTo("Step 1. ");
    assertThat(step.at("/text/paragraphs/0/runs/0/bold").asBoolean()).isTrue();
    assertThat(step.at("/text/paragraphs/0/runs/1/text").asString())
        .isEqualTo("Find a common denominator: 8.");
    assertThat(elements.get(2).at("/text/paragraphs/0/runs/0/text").asString())
        .isEqualTo("Step 2. ");
    JsonNode box = elements.get(3);
    assertThat(box.get("shape").asString()).isEqualTo("rectangle");
    assertThat(box.at("/stroke/color").asString()).isEqualTo("#F2C94C");
    assertThat(box.get("fill").isNull()).isTrue();

    for (JsonNode element : elements) {
      assertThat(element.get("pageId").asString()).isEqualTo(PAGE);
      assertThat(element.get("rotation").asDouble()).isZero();
      assertThat(element.get("opacity").asDouble()).isEqualTo(1);
      assertThat(element.get("locked").asBoolean()).isFalse();
      assertThat(element.has("groupId")).isFalse();
      assertThat(UUID.fromString(element.get("id").asString()).version()).isEqualTo(7);
      if (element.get("type").asString().equals("text")) {
        assertThat(element.get("color").asString()).isEqualTo("#FFFFFF");
        assertThat(element.get("fontFamily").asString()).isEqualTo("sans");
        assertThat(element.get("width").asDouble()).isEqualTo(520);
        assertThat(element.get("align").asString()).isEqualTo("left");
      }
    }
    Set<String> ids = new HashSet<>();
    elements.forEach(e -> ids.add(e.get("id").asString()));
    ids.add(proposal.get("id").asString());
    assertThat(ids).hasSize(5).doesNotContain(EXISTING);
    // Rule 9: validated as the base document plus the proposal.
    assertThat(checked.get().get("elements").size()).isEqualTo(5);
  }

  @Test
  void placementIsTheTopLeftOfTheContent() {
    ProposalBuilder.Outcome outcome =
        builder.build(
            target(
                AiIntent.WORKED_EXAMPLE,
                document("#1F3A2E", true),
                new MessageCommand.Placement(100.257, -20)),
            WORKED);
    List<JsonNode> elements = elements(outcome.proposal());
    double minX = elements.stream().mapToDouble(e -> e.get("x").asDouble()).min().orElseThrow();
    double minY = elements.stream().mapToDouble(e -> e.get("y").asDouble()).min().orElseThrow();
    assertThat(minX).isEqualTo(100.26);
    assertThat(minY).isEqualTo(-20);
  }

  @Test
  void withoutPlacementItGoesRightOfTheSelectionOrBelowThePage() {
    ObjectNode document = document("#1F3A2E", true);
    // The existing rectangle is at (100, 50), 200 x 100.
    ProposalBuilder.Outcome right =
        builder.build(
            new ProposalBuilder.Target(
                AiIntent.WORKED_EXAMPLE, BOARD, PAGE, 37, document, List.of(EXISTING), null),
            WORKED);
    assertThat(min(right, "x")).isEqualTo(340);
    assertThat(min(right, "y")).isEqualTo(50);

    ProposalBuilder.Outcome below =
        builder.build(target(AiIntent.WORKED_EXAMPLE, document, null), WORKED);
    assertThat(min(below, "x")).isEqualTo(100);
    assertThat(min(below, "y")).isEqualTo(190);

    ProposalBuilder.Outcome empty =
        builder.build(target(AiIntent.WORKED_EXAMPLE, document("#1F3A2E", false), null), WORKED);
    assertThat(min(empty, "x")).isZero();
    assertThat(min(empty, "y")).isZero();
    assertThat(elements(empty.proposal()).getFirst().get("index").asString()).isEqualTo("a0");
  }

  @Test
  void textContrastsWithALightBackground() {
    ProposalBuilder.Outcome outcome =
        builder.build(target(AiIntent.WORKED_EXAMPLE, document("#FFFFFF", false), null), WORKED);
    assertThat(elements(outcome.proposal()).getFirst().get("color").asString())
        .isEqualTo("#1A1A1A");
  }

  @Test
  void textIsPlainWithoutControlCharactersAndOneParagraphPerLine() {
    String input =
        "{\"summary\":\"Notes\",\"items\":[{\"kind\":\"paragraph\","
            + "\"text\":\"**not bold**\\tx\\u0007\\nsecond line\"}]}";
    ProposalBuilder.Outcome outcome =
        builder.build(target(AiIntent.GENERAL, document("#1F3A2E", false), null), input);
    JsonNode paragraphs = elements(outcome.proposal()).getFirst().at("/text/paragraphs");
    assertThat(paragraphs.size()).isEqualTo(2);
    assertThat(paragraphs.at("/0/runs/0/text").asString()).isEqualTo("**not bold**x");
    assertThat(paragraphs.at("/0/runs/0/bold").isMissingNode()).isTrue();
    assertThat(paragraphs.at("/1/runs/0/text").asString()).isEqualTo("second line");
  }

  @Test
  void practiceQuestionsAreNumbered() {
    String input =
        "{\"summary\":\"Two questions\",\"items\":[{\"kind\":\"question\",\"text\":\"1/2 + 1/4"
            + " = ?\"},{\"kind\":\"question\",\"text\":\"2/3 + 1/6 = ?\"}]}";
    List<JsonNode> elements =
        elements(
            builder
                .build(target(AiIntent.PRACTICE_QUESTIONS, document("#1F3A2E", false), null), input)
                .proposal());
    assertThat(elements)
        .extracting(e -> e.at("/text/paragraphs/0/runs/0/text").asString())
        .containsExactly("1. ", "2. ");
  }

  @Test
  void aMindMapHasACentreBranchesChildrenAndPlainLines() {
    String input =
        """
        {"summary":"Mind map: Fractions","centre":"Fractions","branches":[
          {"label":"Equivalent fractions","children":["1/2 = 2/4","Simplify"]},
          {"label":"Common denominators"},
          {"label":"Mixed numbers","children":["2 1/2"]}]}
        """;
    List<JsonNode> elements =
        elements(
            builder
                .build(target(AiIntent.MIND_MAP, document("#1F3A2E", false), null), input)
                .proposal());
    // 1 centre + 3 branches + 3 children, then one line per edge (3 + 3).
    assertThat(elements).hasSize(13);
    assertThat(elements.getFirst().get("shape").asString()).isEqualTo("ellipse");
    assertThat(elements.getFirst().at("/label/paragraphs/0/runs/0/text").asString())
        .isEqualTo("Fractions");
    assertThat(elements.getFirst().at("/fill/color").asString()).isEqualTo("#2E5240");
    List<JsonNode> lines =
        elements.stream().filter(e -> e.get("type").asString().equals("line")).toList();
    assertThat(lines).hasSize(6);
    for (JsonNode line : lines) {
      assertThat(line.get("startArrow").asString()).isEqualTo("none");
      assertThat(line.get("endArrow").asString()).isEqualTo("none");
      assertThat(line.get("points").size()).isEqualTo(4);
    }
    assertThat(min(elements, "x")).isZero();
    assertThat(min(elements, "y")).isZero();
  }

  @Test
  void aTableIsAGridOfLabelledRectanglesWithABoldFilledHeader() {
    String input =
        """
        {"summary":"Table: fractions and decimals","title":"Fractions and decimals",
         "header":["Fraction","Decimal"],"rows":[["1/2","0.5"],["3/4",""]]}
        """;
    List<JsonNode> elements =
        elements(
            builder
                .build(target(AiIntent.TABLE, document("#1F3A2E", false), null), input)
                .proposal());
    assertThat(elements).hasSize(7);
    assertThat(elements.getFirst().get("type").asString()).isEqualTo("text");
    JsonNode headerCell = elements.get(1);
    assertThat(headerCell.at("/fill/color").asString()).isEqualTo("#2E5240");
    assertThat(headerCell.at("/label/paragraphs/0/runs/0/bold").asBoolean()).isTrue();
    assertThat(elements.get(3).get("fill").isNull()).isTrue();
    assertThat(elements.get(6).has("label")).isFalse(); // the empty cell
    assertThat(elements.get(1).get("y").asDouble()).isEqualTo(elements.get(2).get("y").asDouble());
    assertThat(elements.get(1).get("x").asDouble()).isEqualTo(elements.get(3).get("x").asDouble());
  }

  @Test
  void invalidCallsAreRejectedNotRepaired() {
    ObjectNode document = document("#1F3A2E", true);
    assertRejected(AiIntent.WORKED_EXAMPLE, document, "not json");
    assertRejected(AiIntent.WORKED_EXAMPLE, document, "[1, 2]");
    assertRejected(AiIntent.WORKED_EXAMPLE, document, "{\"summary\":\"a\",\"summary\":\"b\"}");
    assertRejected(AiIntent.WORKED_EXAMPLE, document, WORKED + " {}");
    assertRejected(
        AiIntent.WORKED_EXAMPLE,
        document,
        "{\"summary\":\"x\",\"items\":[{\"kind\":\"step\",\"text\":\"a\"}],\"colour\":\"red\"}");
    // Kinds and highlights not offered to the intent (answers never go on the board).
    assertRejected(
        AiIntent.PRACTICE_QUESTIONS,
        document,
        "{\"summary\":\"x\",\"items\":[{\"kind\":\"step\",\"text\":\"a\"}]}");
    assertRejected(
        AiIntent.WORKSHEET,
        document,
        "{\"summary\":\"x\",\"items\":[{\"kind\":\"question\",\"text\":\"a\",\"highlight\":true}]}");
    // Intents without proposals.
    assertRejected(AiIntent.EXPLAIN, document, WORKED);
    assertRejected(AiIntent.LESSON_NOTES, document, WORKED);
    // Schema limits.
    assertRejected(
        AiIntent.WORKED_EXAMPLE,
        document,
        "{\"summary\":\"" + "s".repeat(301) + "\",\"items\":[{\"kind\":\"step\",\"text\":\"a\"}]}");
    assertRejected(
        AiIntent.WORKED_EXAMPLE,
        document,
        "{\"summary\":\"x\",\"items\":[{\"kind\":\"step\",\"text\":\""
            + "t".repeat(1901)
            + "\"}]}");
    assertRejected(
        AiIntent.WORKED_EXAMPLE,
        document,
        "{\"summary\":\" \\n \",\"items\":[{\"kind\":\"step\",\"text\":\"a\"}]}");
    assertRejected(
        AiIntent.MIND_MAP,
        document,
        "{\"summary\":\"x\",\"centre\":\"c\",\"branches\":[{\"label\":\"one\"}]}");
    assertRejected(
        AiIntent.TABLE,
        document,
        "{\"summary\":\"x\",\"header\":[\"a\",\"b\"],\"rows\":[[\"1\"]]}");
  }

  @Test
  void aProposalThatBreaksTheDocumentIsRejected() {
    violations.add("/pages/x has 10001 elements; at most 10000 are allowed");
    assertRejected(AiIntent.WORKED_EXAMPLE, document("#1F3A2E", true), WORKED);
  }

  @Test
  void invalidIndexKeysOnThePageAreIgnored() {
    // API section 8 (#124 review): keys go above the highest valid key; invalid ones are ignored.
    ObjectNode document = document("#1F3A2E", true);
    ((ObjectNode) document.at("/elements/" + EXISTING)).put("index", "a5");
    String broken = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e12";
    ObjectNode copy = (ObjectNode) document.at("/elements/" + EXISTING).deepCopy();
    copy.put("id", broken);
    copy.put("index", "z");
    ((ObjectNode) document.get("elements")).set(broken, copy);
    assertThat(FractionalIndex.isValid("z")).isFalse();

    ProposalBuilder.Outcome outcome =
        builder.build(target(AiIntent.WORKED_EXAMPLE, document, null), WORKED);

    assertThat(outcome.accepted()).as(outcome.rejection()).isTrue();
    List<String> indexes =
        elements(outcome.proposal()).stream().map(e -> e.get("index").asString()).toList();
    assertThat(indexes).containsExactly("a6", "a7", "a8", "a9");
    assertThat(ProposalBuilder.highestIndex(document, PAGE)).isEqualTo("a5");

    // A page whose only key is invalid starts from the first key, as an empty page does.
    ObjectNode onlyBroken = document("#1F3A2E", true);
    ((ObjectNode) onlyBroken.at("/elements/" + EXISTING)).put("index", "not a key");
    ProposalBuilder.Outcome fresh =
        builder.build(target(AiIntent.WORKED_EXAMPLE, onlyBroken, null), WORKED);
    assertThat(elements(fresh.proposal()).getFirst().get("index").asString()).isEqualTo("a0");
  }

  @Test
  void textIsWhicheverOfWhiteAndNearBlackContrastsMoreWithTheFill() {
    // API section 8 (#124 review), section 7.3 rule 6: highest WCAG contrast, not luminance 0.5.
    assertThat(Layout.textColourOn("#A0A0A0")).isEqualTo("#1A1A1A");
    assertThat(Layout.relativeLuminance("#A0A0A0")).isLessThan(0.5);
    assertThat(Layout.textColourOn("#000000")).isEqualTo("#FFFFFF");
    assertThat(Layout.textColourOn("#FFFFFF")).isEqualTo("#1A1A1A");
    assertThat(Layout.textColourOn("#1F3A2E")).isEqualTo("#FFFFFF");
    assertThat(Layout.contrastRatio(1, 0)).isEqualTo(21);
    // Each palette's fill takes the palette's own text colour under the same rule.
    for (ProposalBuilder.Palette palette :
        List.of(ProposalBuilder.Palette.DARK, ProposalBuilder.Palette.LIGHT)) {
      assertThat(Layout.textColourOn(palette.fill())).isEqualTo(palette.text());
    }
    // A mid-grey page therefore gets near-black text and the light palette's fills.
    ProposalBuilder.Outcome outcome =
        builder.build(target(AiIntent.WORKED_EXAMPLE, document("#A0A0A0", false), null), WORKED);
    assertThat(elements(outcome.proposal()).getFirst().get("color").asString())
        .isEqualTo("#1A1A1A");
    ProposalBuilder.Outcome table =
        builder.build(
            target(AiIntent.TABLE, document("#A0A0A0", false), null),
            "{\"summary\":\"t\",\"header\":[\"a\"],\"rows\":[[\"1\"]]}");
    assertThat(elements(table.proposal()).getFirst().at("/fill/color").asString())
        .isEqualTo(ProposalBuilder.Palette.LIGHT.fill());
  }

  @Test
  void textThatIsEmptyAfterCleanUpInvalidatesTheProposalButEmptyCellsDoNot() {
    ObjectNode document = document("#1F3A2E", true);
    // Each passes the schema (minLength 1) but is empty once tabs and control characters go.
    assertEmptyTextRejected(
        AiIntent.WORKED_EXAMPLE,
        document,
        "{\"summary\":\"x\",\"items\":[{\"kind\":\"step\",\"text\":\"\\t\\u0007\"}]}");
    assertEmptyTextRejected(
        AiIntent.GENERAL,
        document,
        "{\"summary\":\"x\",\"items\":[{\"kind\":\"paragraph\",\"text\":\" \\n \"}]}");
    assertEmptyTextRejected(
        AiIntent.MIND_MAP,
        document,
        "{\"summary\":\"x\",\"centre\":\"\\t\",\"branches\":[{\"label\":\"a\"},{\"label\":\"b\"}]}");
    assertEmptyTextRejected(
        AiIntent.TABLE,
        document,
        "{\"summary\":\"x\",\"title\":\"\\u0007\",\"header\":[\"a\"],\"rows\":[[\"1\"]]}");

    ProposalBuilder.Outcome table =
        builder.build(
            target(AiIntent.TABLE, document, null),
            "{\"summary\":\"x\",\"header\":[\"a\",\"b\"],\"rows\":[[\"1\",\"\"],[\"\\t\",\"2\"]]}");
    assertThat(table.accepted()).as(table.rejection()).isTrue();
    List<JsonNode> cells = elements(table.proposal());
    assertThat(cells).hasSize(6);
    assertThat(cells.get(3).has("label")).isFalse();
    assertThat(cells.get(4).has("label")).isFalse();
  }

  @Test
  void elementTextIsCountedInCodePoints() {
    // 1,000 astral characters: 1,000 code points, within the schema's 1,900, but 2,000 UTF-16
    // units, which a UTF-16 count would push over the 2,000-character limit with the step prefix.
    String text = new String(Character.toChars(0x1F600)).repeat(1000);
    ProposalBuilder.Outcome outcome =
        builder.build(
            target(AiIntent.WORKED_EXAMPLE, document("#1F3A2E", true), null),
            "{\"summary\":\"x\",\"items\":[{\"kind\":\"step\",\"text\":\"" + text + "\"}]}");
    assertThat(outcome.accepted()).as(outcome.rejection()).isTrue();
  }

  @Test
  void theToolIsOfferedOnlyToIntentsThatAllowProposals() {
    for (AiIntent intent : AiIntent.values()) {
      LayoutTools.Tool tool = LayoutTools.forIntent(intent);
      if (intent.proposalRule() == AiIntent.ProposalRule.NONE) {
        assertThat(tool).as(intent.name()).isNull();
      } else {
        assertThat(tool.offer().name()).isEqualTo("propose_canvas_content");
        assertThat(tool.offer().inputSchema().get("type").asString()).isEqualTo("object");
        assertThat(Instructions.forIntent(intent, null)).contains("propose_canvas_content");
      }
    }
    assertThat(Instructions.forIntent(AiIntent.EXPLAIN, null))
        .doesNotContain("propose_canvas_content");
    assertThat(Instructions.forIntent(AiIntent.WORKSHEET, null)).contains("Never put answers");
  }

  // ---- helpers

  private void assertEmptyTextRejected(AiIntent intent, ObjectNode document, String arguments) {
    ProposalBuilder.Outcome outcome = builder.build(target(intent, document, null), arguments);
    assertThat(outcome.accepted()).as(arguments).isFalse();
    assertThat(outcome.rejection()).isEqualTo("an element's text is empty after clean-up");
  }

  private void assertRejected(AiIntent intent, ObjectNode document, String arguments) {
    ProposalBuilder.Outcome outcome = builder.build(target(intent, document, null), arguments);
    assertThat(outcome.accepted()).as(arguments).isFalse();
    assertThat(outcome.rejection()).isNotBlank();
  }

  private static ProposalBuilder.Target target(
      AiIntent intent, ObjectNode document, MessageCommand.Placement placement) {
    return new ProposalBuilder.Target(intent, BOARD, PAGE, 37, document, List.of(), placement);
  }

  private static List<JsonNode> elements(ObjectNode proposal) {
    assertThat(proposal).isNotNull();
    List<JsonNode> elements = new ArrayList<>();
    for (JsonNode operation : proposal.get("operations")) {
      assertThat(operation.get("op").asString()).isEqualTo("insert");
      elements.add(operation.get("element"));
    }
    return elements;
  }

  private static double min(ProposalBuilder.Outcome outcome, String axis) {
    return min(elements(outcome.proposal()), axis);
  }

  private static double min(List<JsonNode> elements, String axis) {
    return elements.stream().mapToDouble(e -> e.get(axis).asDouble()).min().orElseThrow();
  }

  /** A one-page document; with {@code withElement}, one rectangle at (100, 50), 200 x 100. */
  static ObjectNode document(String background, boolean withElement) {
    ObjectNode document = JSON.createObjectNode();
    document.put("schemaVersion", 1);
    document.put("boardId", BOARD.toString());
    ObjectNode page = document.putObject("pages").putObject(PAGE);
    page.put("id", PAGE);
    page.put("title", "Page 1");
    page.putObject("background").put("color", background).put("pattern", "none");
    document.putArray("pageOrder").add(PAGE);
    ObjectNode elements = document.putObject("elements");
    if (withElement) {
      ObjectNode element = elements.putObject(EXISTING);
      element.put("id", EXISTING);
      element.put("type", "shape");
      element.put("pageId", PAGE);
      element.put("index", "a0");
      element.put("x", 100);
      element.put("y", 50);
      element.put("rotation", 0);
      element.put("opacity", 1);
      element.put("locked", false);
      element.put("shape", "rectangle");
      element.put("width", 200);
      element.put("height", 100);
      element.putNull("stroke");
      element.putNull("fill");
    }
    return document;
  }
}
