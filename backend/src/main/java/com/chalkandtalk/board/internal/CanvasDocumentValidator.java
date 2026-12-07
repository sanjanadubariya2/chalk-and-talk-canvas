package com.chalkandtalk.board.internal;

import static com.chalkandtalk.board.internal.DocumentViolation.pointer;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Server-side validation of a canvas document on save (canvas schema section 5, tasks A3-T3 and
 * A3-T3b). In order:
 *
 * <ol>
 *   <li>Strict JSON parsing (duplicate keys and trailing content are rejected).
 *   <li>{@code schemaVersion}: a whole number other than {@link CanvasSchema#CURRENT_VERSION} is
 *       {@code 422}, so the client knows to migrate. Every other failure is {@code 400}.
 *   <li>The canonical JSON Schema, {@code contracts/canvas/canvas-document.schema.json} ({@link
 *       CanvasJsonSchema}).
 *   <li>The rules the JSON Schema cannot express, once the structure is valid: {@code boardId}
 *       equals the board being saved, invariants 1 to 4, the per-page element limit, stroke and
 *       line point tuples and shape parameters.
 * </ol>
 *
 * <p>The 5 MiB limit is enforced before parsing, by the controller ({@code 413}). {@code
 * custom.data} stays opaque. At most {@value #MAX_REPORTED_ERRORS} violations are reported, each
 * with a JSON Pointer {@code field}.
 */
@Component
class CanvasDocumentValidator {

  /** At most this many violations are reported, to keep error responses small. */
  static final int MAX_REPORTED_ERRORS = 20;

  private static final JsonMapper STRICT_MAPPER =
      JsonMapper.builder()
          .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
          .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
          .build();

  private final CanvasJsonSchema schema = CanvasJsonSchema.shared();

  /**
   * Parses the request body. Duplicate keys are rejected because they would make invariants 1 and 3
   * ambiguous.
   */
  JsonNode parse(byte[] body) {
    try {
      return STRICT_MAPPER.readTree(body);
    } catch (JacksonException e) {
      throw ApiException.validation("The document is not valid JSON.");
    }
  }

  /**
   * Validates a parsed document for the board {@code boardId}.
   *
   * @throws ApiException {@code 422 VALIDATION_FAILED} if {@code schemaVersion} is an unsupported
   *     version, or {@code 400 VALIDATION_FAILED} listing the violations
   */
  void validate(JsonNode document, UUID boardId) {
    if (document == null || !document.isObject()) {
      throw invalid(List.of(new DocumentViolation("", "must be a JSON object")));
    }
    checkSchemaVersion(document.get("schemaVersion"));
    List<DocumentViolation> violations = violations(document, boardId);
    if (!violations.isEmpty()) {
      throw invalid(violations);
    }
  }

  /**
   * The same checks as {@link #validate}, reported instead of thrown: the JSON Schema first, then,
   * if the structure is valid, the invariants. An unsupported {@code schemaVersion} is reported by
   * the JSON Schema.
   *
   * @return at most {@value #MAX_REPORTED_ERRORS} violations; empty if the document is valid
   */
  List<DocumentViolation> violations(JsonNode document, UUID boardId) {
    if (document == null || !document.isObject()) {
      return List.of(new DocumentViolation("", "must be a JSON object"));
    }
    List<DocumentViolation> structural = schema.validate(document, MAX_REPORTED_ERRORS);
    if (!structural.isEmpty()) {
      return structural;
    }
    Violations violations = new Violations();
    checkInvariants(document, boardId, violations);
    return List.copyOf(violations.list);
  }

  /**
   * {@code 422} only for a whole number that is not the current version. A missing, non-numeric or
   * fractional {@code schemaVersion} is left to the JSON Schema ({@code 400}).
   */
  private static void checkSchemaVersion(JsonNode node) {
    if (node == null || !node.isNumber()) {
      return;
    }
    double value = node.doubleValue();
    boolean whole = Double.isFinite(value) && value == Math.rint(value);
    if (whole && value != CanvasSchema.CURRENT_VERSION) {
      String message =
          "schemaVersion "
              + node.asString()
              + " is not supported. The server accepts only schemaVersion "
              + CanvasSchema.CURRENT_VERSION
              + ".";
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          HttpStatus.UNPROCESSABLE_CONTENT,
          message,
          Map.of(
              "supportedSchemaVersion",
              CanvasSchema.CURRENT_VERSION,
              ProblemTypes.ERRORS,
              List.of(
                  new DocumentViolation("/schemaVersion", "is not supported; migrate the document")
                      .toProblemEntry())));
    }
  }

  /**
   * Rules outside the JSON Schema (canvas schema section 5), mirroring {@code
   * canvasInvariantIssues()} and the {@code .check()} rules of the Zod schemas in
   * {@code @cat/contracts}. The document is already structurally valid, so every member read here
   * exists with the right type.
   */
  private static void checkInvariants(JsonNode doc, UUID boardId, Violations violations) {
    if (!doc.get("boardId").stringValue().equalsIgnoreCase(boardId.toString())) {
      violations.add("/boardId", "must equal the ID of the board being saved");
    }

    // 1. pageOrder has no duplicates and lists exactly the keys of pages; page keys equal page ids.
    JsonNode pages = doc.get("pages");
    Set<String> pageIds = new HashSet<>(pages.propertyNames());
    JsonNode order = doc.get("pageOrder");
    Set<String> listed = new HashSet<>();
    for (int i = 0; i < order.size(); i++) {
      String id = order.get(i).stringValue();
      if (!listed.add(id)) {
        violations.add(pointer("/pageOrder", i), "duplicates page " + id);
      } else if (!pageIds.contains(id)) {
        violations.add(pointer("/pageOrder", i), "page " + id + " is not in pages");
      }
    }
    for (Map.Entry<String, JsonNode> page : pages.properties()) {
      String at = pointer("/pages", page.getKey());
      if (!listed.contains(page.getKey())) {
        violations.add("/pageOrder", "must list page " + page.getKey());
      }
      if (!page.getValue().get("id").stringValue().equals(page.getKey())) {
        violations.add(pointer(at, "id"), "must equal its key in pages");
      }
    }

    JsonNode elements = doc.get("elements");
    Map<String, Integer> perPage = new LinkedHashMap<>();
    Map<String, Set<String>> indexesByPage = new HashMap<>();
    for (Map.Entry<String, JsonNode> entry : elements.properties()) {
      if (violations.isFull()) {
        return;
      }
      String key = entry.getKey();
      JsonNode element = entry.getValue();
      String at = pointer("/elements", key);
      String pageId = element.get("pageId").stringValue();

      // 3. Every key equals the element's id.
      if (!element.get("id").stringValue().equals(key)) {
        violations.add(pointer(at, "id"), "must equal its key in elements");
      }
      // 2. pageId exists; groupId references a group element on the same page; no nesting.
      if (!pageIds.contains(pageId)) {
        violations.add(pointer(at, "pageId"), "page " + pageId + " does not exist");
      }
      checkGroup(element, at, elements, violations);
      // 4. index is unique within a page.
      String index = element.get("index").stringValue();
      if (!indexesByPage.computeIfAbsent(pageId, p -> new HashSet<>()).add(index)) {
        violations.add(pointer(at, "index"), "index " + index + " is already used on this page");
      }
      perPage.merge(pageId, 1, Integer::sum);

      switch (element.get("type").stringValue()) {
        case "stroke" -> checkStrokePoints(element.get("points"), at, violations);
        case "line" -> checkLinePoints(element.get("points"), at, violations);
        case "shape" -> checkShapeParameters(element, at, violations);
        default -> {
          // text, image, group and custom have no rules beyond the schema.
        }
      }
    }

    // 6. At most 10,000 elements per page.
    perPage.forEach((pageId, count) -> {
      if (count > CanvasSchema.MAX_ELEMENTS_PER_PAGE) {
        violations.add(
            pointer("/pages", pageId),
            "has "
                + count
                + " elements; at most "
                + CanvasSchema.MAX_ELEMENTS_PER_PAGE
                + " are allowed");
      }
    });
  }

  private static void checkGroup(
      JsonNode element, String at, JsonNode elements, Violations violations) {
    JsonNode groupId = element.get("groupId");
    if (groupId == null) {
      return;
    }
    JsonNode group = elements.get(groupId.stringValue());
    if (group == null || !"group".equals(group.get("type").stringValue())) {
      violations.add(pointer(at, "groupId"), groupId.stringValue() + " is not a group element");
    } else if (!group.get("pageId").equals(element.get("pageId"))) {
      violations.add(pointer(at, "groupId"), "the group is on another page");
    } else if ("group".equals(element.get("type").stringValue())) {
      violations.add(pointer(at, "groupId"), "groups do not nest in v1");
    }
  }

  /** Flattened {@code [x, y, pressure]} triples with pressure 0..1. */
  private static void checkStrokePoints(JsonNode points, String at, Violations violations) {
    if (points.size() % 3 != 0) {
      violations.add(pointer(at, "points"), "must be [x, y, pressure] triples");
      return;
    }
    for (int i = 2; i < points.size(); i += 3) {
      double pressure = points.get(i).doubleValue();
      if (!(pressure >= 0 && pressure <= 1)) {
        violations.add(pointer(pointer(at, "points"), i), "pressure must be 0..1");
        return;
      }
    }
  }

  /** Flattened {@code [x, y]} pairs. */
  private static void checkLinePoints(JsonNode points, String at, Violations violations) {
    if (points.size() % 2 != 0) {
      violations.add(pointer(at, "points"), "must be [x, y] pairs");
    }
  }

  /** Shape parameters apply only to their own kinds; a polygon needs {@code sides}. */
  private static void checkShapeParameters(JsonNode shape, String at, Violations violations) {
    String kind = shape.get("shape").stringValue();
    if ("polygon".equals(kind) && !shape.has("sides")) {
      violations.add(pointer(at, "sides"), "polygon shapes need sides (3..12)");
    }
    onlyFor(shape, kind, "sides", List.of("polygon"), at, violations);
    onlyFor(shape, kind, "sweep", List.of("sector"), at, violations);
    onlyFor(shape, kind, "innerRatio", List.of("ring"), at, violations);
    onlyFor(
        shape, kind, "cornerRadius", List.of("rounded-rectangle", "sticky-note"), at, violations);
  }

  private static void onlyFor(
      JsonNode shape,
      String kind,
      String parameter,
      List<String> kinds,
      String at,
      Violations violations) {
    if (shape.has(parameter) && !kinds.contains(kind)) {
      violations.add(
          pointer(at, parameter), parameter + " applies only to " + String.join(" and ", kinds));
    }
  }

  private static ApiException invalid(List<DocumentViolation> violations) {
    DocumentViolation first = violations.getFirst();
    String where = first.field().isEmpty() ? "the document" : first.field();
    return new ApiException(
        ErrorCode.VALIDATION_FAILED,
        "The document is invalid: " + where + " " + first.message() + ".",
        Map.of(
            ProblemTypes.ERRORS,
            violations.stream()
                .limit(MAX_REPORTED_ERRORS)
                .map(DocumentViolation::toProblemEntry)
                .toList()));
  }

  /** Collects up to {@link #MAX_REPORTED_ERRORS} violations. */
  private static final class Violations {

    private final List<DocumentViolation> list = new ArrayList<>();

    void add(String field, String message) {
      if (!isFull()) {
        list.add(new DocumentViolation(field, message));
      }
    }

    boolean isFull() {
      return list.size() >= MAX_REPORTED_ERRORS;
    }
  }
}
