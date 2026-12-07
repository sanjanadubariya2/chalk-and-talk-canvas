package com.chalkandtalk.ai.internal;

import com.chalkandtalk.board.api.CanvasDocumentCheck;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.Ids;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Turns one call of the proposal tool into a {@code CanvasProposal} (AI contract section 7), or
 * rejects it. The model's arguments are untrusted input: they are parsed strictly, checked against
 * the tool's JSON Schema ({@link LayoutTools}), laid out by the server (section 7.3 rules 1 to 8),
 * and the result is validated like a save of the base document plus the proposal (rule 9). Anything
 * that fails is discarded, never repaired.
 *
 * <p>Nothing is written to the board: the teacher applies a proposal on the client (section 7.5).
 * The v1 server emits only {@code insert} operations of {@code text}, four {@code shape} kinds and
 * {@code line} (section 7.2).
 */
@Component
class ProposalBuilder {

  /** What the proposal is built against, captured before the stream starts. */
  record Target(
      AiIntent intent,
      UUID boardId,
      String pageId,
      long baseRevision,
      JsonNode document,
      List<String> selectedElementIds,
      MessageCommand.Placement placement) {}

  /** The proposal, or why the model's call was discarded (for the log only). */
  record Outcome(ObjectNode proposal, String rejection) {

    static Outcome rejected(String reason) {
      return new Outcome(null, reason);
    }

    boolean accepted() {
      return proposal != null;
    }
  }

  /** Section 7.1: at most 200 operations and 256 KiB serialised. */
  static final int MAX_OPERATIONS = 200;

  static final int MAX_PROPOSAL_BYTES = 256 * 1024;

  /** Section 7.3 rule 8. */
  static final int MAX_ELEMENT_TEXT = 2_000;

  /** Section 7.5 rule 4. */
  static final double MAX_COORDINATE = 1_000_000;

  static final Set<String> SHAPE_KINDS = Set.of("rectangle", "ellipse", "triangle", "diamond");

  // Section 7.3 rule 7, and the layout of the server's own shapes.
  static final double TEXT_WIDTH = 520;
  static final double HEADING_SIZE = 32;
  static final double BODY_SIZE = 24;
  static final double ITEM_GAP = 16;
  static final double PLACEMENT_GAP = 40;

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static final JsonMapper STRICT =
      JsonMapper.builder()
          .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
          .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
          .build();

  private final CanvasDocumentCheck documentCheck;
  private final Clock clock;

  ProposalBuilder(CanvasDocumentCheck documentCheck, Clock clock) {
    this.documentCheck = documentCheck;
    this.clock = clock;
  }

  /** Builds the proposal for one tool call. Never throws for bad input: it rejects it. */
  Outcome build(Target target, String arguments) {
    LayoutTools.Tool tool = LayoutTools.forIntent(target.intent());
    if (tool == null) {
      return Outcome.rejected("the intent " + target.intent() + " allows no proposal");
    }
    JsonNode input;
    try {
      input = STRICT.readTree(arguments == null ? "" : arguments);
    } catch (JacksonException e) {
      return Outcome.rejected("the tool arguments are not one JSON object");
    }
    if (input == null || !input.isObject()) {
      return Outcome.rejected("the tool arguments are not one JSON object");
    }
    List<String> violations = tool.violations(input);
    if (!violations.isEmpty()) {
      return Outcome.rejected("the tool arguments do not match the schema: " + violations);
    }
    try {
      Palette palette = Palette.forBackground(backgroundColour(target));
      List<ObjectNode> drafts =
          switch (tool.layout()) {
            case STACK -> stack(input.get("items"), palette);
            case MIND_MAP -> mindMap(input, palette);
            case TABLE -> table(input, palette);
          };
      ObjectNode proposal = assemble(target, Text.oneLineSummary(input.get("summary")), drafts);
      validate(target, proposal);
      return new Outcome(proposal, null);
    } catch (Invalid e) {
      return Outcome.rejected(e.getMessage());
    }
  }

  // ---- layouts (relative coordinates; assemble() moves them into place)

  private static List<ObjectNode> stack(JsonNode items, Palette palette) {
    List<ObjectNode> out = new ArrayList<>();
    double y = 0;
    int step = 0;
    int question = 0;
    for (JsonNode item : items) {
      String kind = item.get("kind").stringValue();
      String text = item.get("text").stringValue();
      ObjectNode element =
          switch (kind) {
            case "heading", "section" ->
                textElement(0, y, HEADING_SIZE, palette.text(), null, text, true);
            case "step" ->
                textElement(0, y, BODY_SIZE, palette.text(), "Step " + ++step + ". ", text, false);
            case "question" ->
                textElement(0, y, BODY_SIZE, palette.text(), ++question + ". ", text, false);
            default -> textElement(0, y, BODY_SIZE, palette.text(), null, text, false);
          };
      double height = Layout.textHeight(element);
      out.add(element);
      if (item.path("highlight").asBoolean(false)) {
        out.add(
            shape(
                "rectangle",
                -10,
                y - 10,
                TEXT_WIDTH + 20,
                height + 20,
                stroke(palette.accent(), 3, "solid"),
                null,
                null));
      }
      y += height + ITEM_GAP;
    }
    return out;
  }

  private static List<ObjectNode> mindMap(JsonNode input, Palette palette) {
    double centreW = 240;
    double centreH = 100;
    double branchW = 220;
    double branchH = 70;
    double childW = 180;
    double childH = 56;
    double childGap = 12;
    double blockGap = 30;
    double reach = 80;
    double childReach = 60;

    List<ObjectNode> shapes = new ArrayList<>();
    List<ObjectNode> lines = new ArrayList<>();
    shapes.add(
        shape(
            "ellipse",
            0,
            0,
            centreW,
            centreH,
            stroke(palette.accent(), 3, "solid"),
            palette.fill(),
            richText(null, input.get("centre").stringValue(), true)));

    List<JsonNode> branches = new ArrayList<>();
    input.get("branches").forEach(branches::add);
    int rightCount = (branches.size() + 1) / 2;
    for (int side = 0; side < 2; side++) {
      List<JsonNode> group =
          side == 0
              ? branches.subList(0, rightCount)
              : branches.subList(rightCount, branches.size());
      boolean right = side == 0;
      double total = 0;
      List<Double> blockHeights = new ArrayList<>();
      for (JsonNode branch : group) {
        int children = branch.path("children").size();
        double block = Math.max(branchH, children * (childH + childGap) - childGap);
        blockHeights.add(block);
        total += block;
      }
      total += blockGap * Math.max(0, group.size() - 1);
      double top = centreH / 2 - total / 2;
      for (int i = 0; i < group.size(); i++) {
        JsonNode branch = group.get(i);
        double block = blockHeights.get(i);
        double branchX = right ? centreW + reach : -reach - branchW;
        double branchY = top + (block - branchH) / 2;
        shapes.add(
            shape(
                "rectangle",
                branchX,
                branchY,
                branchW,
                branchH,
                stroke(palette.text(), 2, "solid"),
                null,
                richText(null, branch.get("label").stringValue(), false)));
        double fromX = right ? centreW : 0;
        double toX = right ? branchX : branchX + branchW;
        lines.add(line(fromX, centreH / 2, toX, branchY + branchH / 2, palette.text()));

        JsonNode children = branch.path("children");
        double childrenHeight = children.size() * (childH + childGap) - childGap;
        double childTop = top + (block - childrenHeight) / 2;
        for (int j = 0; j < children.size(); j++) {
          double childX = right ? branchX + branchW + childReach : branchX - childReach - childW;
          double childY = childTop + j * (childH + childGap);
          shapes.add(
              shape(
                  "rectangle",
                  childX,
                  childY,
                  childW,
                  childH,
                  stroke(palette.text(), 2, "dashed"),
                  null,
                  richText(null, children.get(j).stringValue(), false)));
          double startX = right ? branchX + branchW : branchX;
          double endX = right ? childX : childX + childW;
          lines.add(line(startX, branchY + branchH / 2, endX, childY + childH / 2, palette.text()));
        }
        top += block + blockGap;
      }
    }
    List<ObjectNode> out = new ArrayList<>(shapes);
    out.addAll(lines);
    return out;
  }

  private static List<ObjectNode> table(JsonNode input, Palette palette) {
    JsonNode header = input.get("header");
    int columns = header.size();
    List<JsonNode> rows = new ArrayList<>();
    rows.add(header);
    for (JsonNode row : input.get("rows")) {
      if (row.size() != columns) {
        throw new Invalid("a table row has " + row.size() + " cells; the header has " + columns);
      }
      rows.add(row);
    }
    double[] widths = new double[columns];
    for (int c = 0; c < columns; c++) {
      int longest = 0;
      for (JsonNode row : rows) {
        longest = Math.max(longest, Text.clean(row.get(c).stringValue()).length());
      }
      widths[c] = Math.clamp(longest * Layout.CELL_CHAR_WIDTH + 24, 120, 320);
    }
    double tableWidth = 0;
    for (double width : widths) {
      tableWidth += width;
    }

    List<ObjectNode> out = new ArrayList<>();
    double y = 0;
    JsonNode title = input.get("title");
    if (title != null) {
      ObjectNode element =
          textElement(0, 0, HEADING_SIZE, palette.text(), null, title.stringValue(), true);
      element.put("width", Math.max(tableWidth, 200));
      out.add(element);
      y = Layout.textHeight(element) + 10;
    }
    for (int r = 0; r < rows.size(); r++) {
      JsonNode row = rows.get(r);
      double height = 48;
      for (int c = 0; c < columns; c++) {
        height =
            Math.max(height, Layout.cellHeight(Text.clean(row.get(c).stringValue()), widths[c]));
      }
      double x = 0;
      for (int c = 0; c < columns; c++) {
        String cell = row.get(c).stringValue();
        boolean isHeader = r == 0;
        out.add(
            shape(
                "rectangle",
                x,
                y,
                widths[c],
                height,
                stroke(palette.text(), 2, "solid"),
                isHeader ? palette.fill() : null,
                Text.clean(cell).isEmpty() ? null : richText(null, cell, isHeader)));
        x += widths[c];
      }
      y += height;
    }
    return out;
  }

  // ---- element factories

  private static ObjectNode textElement(
      double x,
      double y,
      double fontSize,
      String colour,
      String prefix,
      String text,
      boolean bold) {
    ObjectNode element = JSON.createObjectNode();
    element.put("type", "text");
    element.put("x", x);
    element.put("y", y);
    element.set("text", richText(prefix, text, bold));
    element.put("width", TEXT_WIDTH);
    element.put("fontFamily", "sans");
    element.put("fontSize", fontSize);
    element.put("color", colour);
    element.put("align", "left");
    return element;
  }

  private static ObjectNode shape(
      String kind,
      double x,
      double y,
      double width,
      double height,
      ObjectNode stroke,
      String fill,
      ObjectNode label) {
    ObjectNode element = JSON.createObjectNode();
    element.put("type", "shape");
    element.put("x", x);
    element.put("y", y);
    element.put("shape", kind);
    element.put("width", width);
    element.put("height", height);
    element.set("stroke", stroke);
    if (fill == null) {
      element.putNull("fill");
    } else {
      element.set("fill", JSON.createObjectNode().put("color", fill));
    }
    if (label != null) {
      element.set("label", label);
    }
    return element;
  }

  private static ObjectNode line(double x1, double y1, double x2, double y2, String colour) {
    ObjectNode element = JSON.createObjectNode();
    element.put("type", "line");
    element.put("x", x1);
    element.put("y", y1);
    ArrayNode points = element.putArray("points");
    points.add(0.0).add(0.0).add(round(x2 - x1)).add(round(y2 - y1));
    element.put("curve", "straight");
    element.set("stroke", stroke(colour, 2, "solid"));
    element.put("startArrow", "none");
    element.put("endArrow", "none");
    return element;
  }

  private static ObjectNode stroke(String colour, double width, String dash) {
    return JSON.createObjectNode().put("color", colour).put("width", width).put("dash", dash);
  }

  /**
   * Section 7.3 rule 8: the model's text as plain runs, one paragraph per line; Markdown is not
   * interpreted. {@code prefix} (a step or question number) is a bold run before the first line.
   */
  private static ObjectNode richText(String prefix, String text, boolean bold) {
    String clean = Text.clean(text);
    if (clean.isBlank()) {
      // API section 8 (#124 review): empty text after clean-up invalidates the proposal; it is
      // never repaired. Empty table cells never get here: they have no label.
      throw new Invalid("an element's text is empty after clean-up");
    }
    // Characters are code points, as JSON Schema's maxLength counts them in the tool schema.
    int length =
        clean.codePointCount(0, clean.length())
            + (prefix == null ? 0 : prefix.codePointCount(0, prefix.length()));
    if (length > MAX_ELEMENT_TEXT) {
      throw new Invalid("an element's text has " + length + " characters");
    }
    ObjectNode rich = JSON.createObjectNode();
    ArrayNode paragraphs = rich.putArray("paragraphs");
    String[] lines = clean.split("\n", -1);
    for (int i = 0; i < lines.length; i++) {
      ArrayNode runs = paragraphs.addObject().putArray("runs");
      if (i == 0 && prefix != null) {
        runs.addObject().put("text", prefix).put("bold", true);
      }
      if (!lines[i].isEmpty()) {
        ObjectNode run = runs.addObject().put("text", lines[i]);
        if (bold) {
          run.put("bold", true);
        }
      }
    }
    return rich;
  }

  // ---- placement, IDs and indexes (section 7.3 rules 1 to 5)

  private ObjectNode assemble(Target target, String summary, List<ObjectNode> drafts) {
    if (drafts.isEmpty()) {
      throw new Invalid("the layout produced no elements");
    }
    Layout.Box content = Layout.Box.EMPTY;
    for (ObjectNode draft : drafts) {
      content = content.union(Layout.bounds(draft));
    }
    double[] origin = origin(target);
    double dx = origin[0] - content.minX();
    double dy = origin[1] - content.minY();

    JsonNode existing = target.document().path("elements");
    Set<String> taken = new HashSet<>(existing.propertyNames());
    List<String> indexes =
        FractionalIndex.keysAfter(highestIndex(target.document(), target.pageId()), drafts.size());

    ObjectNode proposal = JSON.createObjectNode();
    proposal.put("id", newId(taken));
    proposal.put("summary", summary);
    proposal.put("boardId", target.boardId().toString());
    proposal.put("pageId", target.pageId());
    proposal.put("baseRevision", target.baseRevision());
    ArrayNode operations = proposal.putArray("operations");
    for (int i = 0; i < drafts.size(); i++) {
      ObjectNode draft = drafts.get(i);
      ObjectNode element = JSON.createObjectNode();
      element.put("id", newId(taken));
      element.put("type", draft.get("type").stringValue());
      element.put("pageId", target.pageId());
      element.put("index", indexes.get(i));
      element.put("x", round(draft.get("x").doubleValue() + dx));
      element.put("y", round(draft.get("y").doubleValue() + dy));
      element.put("rotation", 0);
      element.put("opacity", 1);
      element.put("locked", false);
      for (String name : draft.propertyNames()) {
        if (!Set.of("type", "x", "y").contains(name)) {
          element.set(name, roundAll(draft.get(name)));
        }
      }
      operations.addObject().put("op", "insert").set("element", element);
    }
    return proposal;
  }

  /** Rule 4: the placement, else right of the selection, else below the page content, else 0,0. */
  private static double[] origin(Target target) {
    if (target.placement() != null) {
      return new double[] {target.placement().x(), target.placement().y()};
    }
    JsonNode elements = target.document().path("elements");
    Layout.Box selection = Layout.Box.EMPTY;
    for (String id : target.selectedElementIds()) {
      selection = selection.union(Layout.bounds(elements.path(id)));
    }
    if (!selection.isEmpty()) {
      return new double[] {selection.maxX() + PLACEMENT_GAP, selection.minY()};
    }
    Layout.Box page = Layout.Box.EMPTY;
    for (JsonNode element : ContextAssembler.elementsOnPage(target.document(), target.pageId())) {
      page = page.union(Layout.bounds(element));
    }
    if (!page.isEmpty()) {
      return new double[] {page.minX(), page.maxY() + PLACEMENT_GAP};
    }
    return new double[] {0, 0};
  }

  /**
   * Rule 3: the highest <em>valid</em> fractional-index key on the page; keys compare as plain
   * strings. Invalid keys are ignored, so one malformed key never makes every proposal on the page
   * fail (API section 8, #124 review: index keys are advisory and the client re-keys on apply).
   */
  static String highestIndex(JsonNode document, String pageId) {
    String highest = null;
    for (JsonNode element : ContextAssembler.elementsOnPage(document, pageId)) {
      String index = element.path("index").asString("");
      if (FractionalIndex.isValid(index) && (highest == null || index.compareTo(highest) > 0)) {
        highest = index;
      }
    }
    return highest;
  }

  /** Rule 1: UUID v7, never one the base document or this proposal already uses. */
  private String newId(Set<String> taken) {
    while (true) {
      String id = Ids.newId(clock).toString();
      if (taken.add(id)) {
        return id;
      }
    }
  }

  private static String backgroundColour(Target target) {
    return target
        .document()
        .path("pages")
        .path(target.pageId())
        .path("background")
        .path("color")
        .asString("#FFFFFF");
  }

  // ---- validation (rule 9 and the client's rules in section 7.5)

  private void validate(Target target, ObjectNode proposal) {
    String summary = proposal.get("summary").stringValue();
    if (summary.isEmpty() || summary.length() > 300) {
      throw new Invalid("the summary has " + summary.length() + " characters");
    }
    JsonNode operations = proposal.get("operations");
    int cap = Math.min(MAX_OPERATIONS, target.intent().maxOperations());
    if (operations.isEmpty() || operations.size() > cap) {
      throw new Invalid(
          "the proposal has " + operations.size() + " operations; at most " + cap + " allowed");
    }
    byte[] serialised = JSON.writeValueAsBytes(proposal);
    if (serialised.length > MAX_PROPOSAL_BYTES) {
      throw new Invalid("the proposal is " + serialised.length + " bytes");
    }
    JsonNode existing = target.document().path("elements");
    Set<String> ids = new HashSet<>();
    for (JsonNode operation : operations) {
      JsonNode element = operation.get("element");
      String id = element.get("id").stringValue();
      String type = element.get("type").stringValue();
      boolean allowed =
          type.equals("text")
              || type.equals("line")
              || (type.equals("shape") && SHAPE_KINDS.contains(element.path("shape").asString("")));
      if (!operation.get("op").stringValue().equals("insert") || !allowed) {
        throw new Invalid("operation " + operation.get("op") + " of " + type + " is not allowed");
      }
      if (!ids.add(id) || existing.has(id)) {
        throw new Invalid("element ID " + id + " is not new");
      }
      if (!target.pageId().equals(element.get("pageId").stringValue())
          || element.get("locked").booleanValue()
          || element.has("groupId")) {
        throw new Invalid("element " + id + " has the wrong page, a lock or a group");
      }
      for (String axis : List.of("x", "y")) {
        double value = element.get(axis).doubleValue();
        if (!Double.isFinite(value) || Math.abs(value) > MAX_COORDINATE) {
          throw new Invalid("element " + id + " has " + axis + " = " + value);
        }
      }
    }
    ObjectNode merged = (ObjectNode) target.document().deepCopy();
    ObjectNode mergedElements = (ObjectNode) merged.get("elements");
    for (JsonNode operation : operations) {
      JsonNode element = operation.get("element");
      mergedElements.set(element.get("id").stringValue(), element);
    }
    if (JSON.writeValueAsBytes(merged).length > CanvasSchema.MAX_DOCUMENT_BYTES) {
      throw new Invalid("the document would exceed " + CanvasSchema.MAX_DOCUMENT_BYTES + " bytes");
    }
    List<String> violations = documentCheck.violations(merged, target.boardId());
    if (!violations.isEmpty()) {
      throw new Invalid("the document with the proposal is invalid: " + violations);
    }
  }

  // ---- helpers

  static double round(double value) {
    return Math.round(value * 100) / 100.0;
  }

  /** Rounds every number in {@code node} to 2 decimal places (rule 4). */
  private static JsonNode roundAll(JsonNode node) {
    if (node.isNumber()) {
      return JSON.getNodeFactory().numberNode(round(node.doubleValue()));
    }
    if (node.isArray()) {
      ArrayNode copy = JSON.createArrayNode();
      node.forEach(item -> copy.add(roundAll(item)));
      return copy;
    }
    if (node.isObject()) {
      ObjectNode copy = JSON.createObjectNode();
      for (String name : node.propertyNames()) {
        copy.set(name, roundAll(node.get(name)));
      }
      return copy;
    }
    return node;
  }

  /** A rejected layout. */
  static final class Invalid extends RuntimeException {

    private static final long serialVersionUID = 1L;

    Invalid(String message) {
      super(message, null, false, false);
    }
  }

  /**
   * Rule 6: text and line colours contrast with the page background; accents come from a fixed
   * palette, one set for dark and one for light backgrounds. The text colour is whichever of {@code
   * #FFFFFF} and {@code #1A1A1A} has the higher WCAG contrast ratio against the background (API
   * section 8, #124 review), and each palette's fill is chosen so the same rule gives the palette's
   * text colour on it.
   */
  record Palette(String text, String accent, String fill) {

    static final Palette DARK = new Palette(Layout.WHITE, "#F2C94C", "#2E5240");
    static final Palette LIGHT = new Palette(Layout.NEAR_BLACK, "#B54708", "#D9EAD3");

    static Palette forBackground(String colour) {
      return Layout.WHITE.equals(Layout.textColourOn(colour)) ? DARK : LIGHT;
    }
  }
}
