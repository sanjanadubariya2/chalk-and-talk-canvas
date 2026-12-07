package com.chalkandtalk.ai.internal;

import com.networknt.schema.Error;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaLocation;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The provider tool through which the model proposes canvas content (AI contract section 7.3). The
 * model never writes canvas JSON: it fills in a small layout description, which is checked against
 * the same JSON Schema that is offered to the provider, and {@link ProposalBuilder} turns it into
 * canvas elements. The schemas are backend internals; only the resulting proposals are contract.
 *
 * <p>Three layouts exist:
 *
 * <ul>
 *   <li>{@link Layout#STACK}: an ordered list of headings, paragraphs, steps, questions and section
 *       titles, placed top to bottom. The item kinds offered depend on the intent: practice
 *       questions and worksheets get no step or highlight, and no kind is meant for answers
 *       (sections 9.3 and 9.7: answers never go on the board).
 *   <li>{@link Layout#MIND_MAP}: a central idea, 2 to 8 branches, up to 4 children each (9.8).
 *   <li>{@link Layout#TABLE}: an optional title, a header row and up to 11 rows, at most 6 columns
 *       (9.9).
 * </ul>
 *
 * <p>JSON Schema's {@code maxLength} counts code points. The proposal summary limit of 300 (section
 * 7.5) is checked the way the client's Zod schema counts it, in UTF-16 code units. The tool schema
 * therefore allows a summary of at most 150 code points, which is never more than 300 code units.
 * Element text is limited in code points on both sides, so its schema limits need no margin.
 */
final class LayoutTools {

  /** The tool name offered to the provider. */
  static final String TOOL_NAME = "propose_canvas_content";

  /** A layout description as the model writes it. */
  enum Layout {
    STACK,
    MIND_MAP,
    TABLE
  }

  /** One intent's tool: what is offered to the provider, and the check of what comes back. */
  record Tool(Layout layout, AiProvider.ProposalTool offer, Schema schema) {

    /**
     * @return the schema violations of {@code input}, at most five, as text; empty if valid
     */
    List<String> violations(JsonNode input) {
      List<Error> errors = schema.validate(input);
      return errors.stream()
          .limit(5)
          .map(error -> error.getInstanceLocation() + " " + error.getMessage())
          .toList();
    }
  }

  private static final JsonMapper JSON = JsonMapper.builder().build();

  /** Built on first use, after the schema constants below are initialised. */
  private static final class Holder {
    private static final Map<AiIntent, Tool> TOOLS = build();
  }

  private LayoutTools() {}

  /**
   * @return the tool for {@code intent}, or {@code null} when the intent allows no proposal
   *     (section 9.10)
   */
  static Tool forIntent(AiIntent intent) {
    return Holder.TOOLS.get(intent);
  }

  private static Map<AiIntent, Tool> build() {
    Map<AiIntent, Tool> tools = new EnumMap<>(AiIntent.class);
    for (AiIntent intent : AiIntent.values()) {
      String schema =
          switch (intent) {
            case WORKED_EXAMPLE -> stack(List.of("heading", "paragraph", "step"), true, 20);
            case PRACTICE_QUESTIONS ->
                stack(List.of("heading", "paragraph", "question"), false, 40);
            case WORKSHEET ->
                stack(List.of("heading", "paragraph", "section", "question"), false, 60);
            case GENERAL -> stack(List.of("heading", "paragraph", "step", "question"), true, 20);
            case MIND_MAP -> MIND_MAP_SCHEMA;
            case TABLE -> TABLE_SCHEMA;
            case EXPLAIN, LESSON_NOTES, SUMMARIZE -> null;
          };
      if (schema == null) {
        continue;
      }
      Layout layout =
          switch (intent) {
            case MIND_MAP -> Layout.MIND_MAP;
            case TABLE -> Layout.TABLE;
            default -> Layout.STACK;
          };
      String id = "urn:chalkandtalk:ai-tool:" + intent.name().toLowerCase(Locale.ROOT);
      SchemaRegistry registry =
          SchemaRegistry.withDefaultDialect(
              SpecificationVersion.DRAFT_2020_12, builder -> builder.schemas(Map.of(id, schema)));
      Schema compiled = registry.getSchema(SchemaLocation.of(id));
      compiled.initializeValidators();
      JsonNode offered = JSON.readTree(schema);
      tools.put(
          intent,
          new Tool(
              layout,
              new AiProvider.ProposalTool(TOOL_NAME, description(layout), offered),
              compiled));
    }
    return Map.copyOf(tools);
  }

  private static String description(Layout layout) {
    return switch (layout) {
      case STACK ->
          "Propose content for the teacher to place on the board, as an ordered list of items"
              + " shown top to bottom. Plain text only: no Markdown, no answers.";
      case MIND_MAP ->
          "Propose a mind map for the board: a central idea with branches and optional children."
              + " Plain text labels only.";
      case TABLE ->
          "Propose a table for the board: a header row and data rows with the same number of"
              + " cells. Plain text cells only.";
    };
  }

  private static String stack(List<String> kinds, boolean highlight, int maxItems) {
    String kindEnum = kinds.stream().map(k -> "\"" + k + "\"").collect(Collectors.joining(", "));
    String highlightProperty =
        highlight
            ? """
            ,
                    "highlight": {
                      "type": "boolean",
                      "description": "Draw a box around this item, for example the final answer."
                    }\
            """
            : "";
    return """
    {
      "type": "object",
      "additionalProperties": false,
      "required": ["summary", "items"],
      "properties": {
        "summary": {
          "type": "string", "minLength": 1, "maxLength": 150,
          "description": "One line describing the content, shown to the teacher."
        },
        "items": {
          "type": "array", "minItems": 1, "maxItems": %d,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind", "text"],
            "properties": {
              "kind": { "enum": [%s] },
              "text": {
                "type": "string", "minLength": 1, "maxLength": 1900,
                "description": "Plain text. Steps and questions are numbered by the board."
              }%s
            }
          }
        }
      }
    }
    """
        .formatted(maxItems, kindEnum, highlightProperty);
  }

  private static final String LABEL =
      "{ \"type\": \"string\", \"minLength\": 1, \"maxLength\": 80 }";

  private static final String MIND_MAP_SCHEMA =
      """
      {
        "type": "object",
        "additionalProperties": false,
        "required": ["summary", "centre", "branches"],
        "properties": {
          "summary": { "type": "string", "minLength": 1, "maxLength": 150 },
          "centre": %1$s,
          "branches": {
            "type": "array", "minItems": 2, "maxItems": 8,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["label"],
              "properties": {
                "label": %1$s,
                "children": { "type": "array", "maxItems": 4, "items": %1$s }
              }
            }
          }
        }
      }
      """
          .formatted(LABEL);

  private static final String CELL = "{ \"type\": \"string\", \"maxLength\": 200 }";

  private static final String TABLE_SCHEMA =
      """
      {
        "type": "object",
        "additionalProperties": false,
        "required": ["summary", "header", "rows"],
        "properties": {
          "summary": { "type": "string", "minLength": 1, "maxLength": 150 },
          "title": { "type": "string", "minLength": 1, "maxLength": 200 },
          "header": { "type": "array", "minItems": 1, "maxItems": 6, "items": %1$s },
          "rows": {
            "type": "array", "minItems": 1, "maxItems": 11,
            "items": { "type": "array", "minItems": 1, "maxItems": 6, "items": %1$s }
          }
        }
      }
      """
          .formatted(CELL);
}
