package com.chalkandtalk.board.internal;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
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
 * Server-side validation of a canvas document on save (canvas schema section 5, task A3-T3).
 *
 * <p>Checks the envelope ({@code schemaVersion}, {@code boardId}, {@code pages}, {@code pageOrder},
 * {@code elements}), the page and element-per-page limits and invariants 1 to 3. Element bodies are
 * otherwise opaque. <strong>Gap:</strong> full structural validation against {@code
 * contracts/canvas/canvas-document.schema.json} is added once that schema exists (A2-T2/AR-T2).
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
   * @throws ApiException {@code 422} if {@code schemaVersion} is not the current version, or {@code
   *     VALIDATION_FAILED} listing the violations
   */
  void validate(JsonNode document, UUID boardId) {
    Violations violations = new Violations();
    if (document == null || !document.isObject()) {
      violations.add("document", "must be a JSON object");
      violations.throwIfAny();
      return;
    }
    checkSchemaVersion(document.get("schemaVersion"), violations);
    violations.throwIfAny();

    JsonNode boardIdNode = document.get("boardId");
    if (boardIdNode == null || !boardIdNode.isString()) {
      violations.add("boardId", "must be a string");
    } else if (!boardIdNode.stringValue().equalsIgnoreCase(boardId.toString())) {
      violations.add("boardId", "must equal the ID of the board being saved");
    }

    Set<String> pageIds = checkPages(document.get("pages"), violations);
    checkPageOrder(document.get("pageOrder"), pageIds, violations);
    checkElements(document.get("elements"), pageIds, violations);
    violations.throwIfAny();
  }

  private static void checkSchemaVersion(JsonNode node, Violations violations) {
    if (node == null || !node.isIntegralNumber()) {
      violations.add("schemaVersion", "must be an integer");
      return;
    }
    if (!node.isInt() || node.intValue() != CanvasSchema.CURRENT_VERSION) {
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          HttpStatus.UNPROCESSABLE_CONTENT,
          "schemaVersion "
              + node.asString()
              + " is not supported. The server accepts only schemaVersion "
              + CanvasSchema.CURRENT_VERSION
              + ".",
          Map.of("supportedSchemaVersion", CanvasSchema.CURRENT_VERSION));
    }
  }

  /** Returns the page IDs (keys of {@code pages}); empty if {@code pages} is invalid. */
  private static Set<String> checkPages(JsonNode pages, Violations violations) {
    if (pages == null || !pages.isObject()) {
      violations.add("pages", "must be an object");
      return Set.of();
    }
    if (pages.size() > CanvasSchema.MAX_PAGES) {
      violations.add("pages", "must contain at most " + CanvasSchema.MAX_PAGES + " pages");
    }
    for (Map.Entry<String, JsonNode> page : pages.properties()) {
      if (!page.getValue().isObject()) {
        violations.add("pages." + page.getKey(), "must be an object");
      }
    }
    return new HashSet<>(pages.propertyNames());
  }

  /** Invariant 1: non-empty, no duplicates, exactly the keys of {@code pages}. */
  private static void checkPageOrder(JsonNode order, Set<String> pageIds, Violations violations) {
    if (order == null || !order.isArray()) {
      violations.add("pageOrder", "must be an array");
      return;
    }
    if (order.isEmpty()) {
      violations.add("pageOrder", "must contain at least one page");
      return;
    }
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < order.size(); i++) {
      JsonNode id = order.get(i);
      String field = "pageOrder[" + i + "]";
      if (!id.isString()) {
        violations.add(field, "must be a string");
      } else if (!seen.add(id.stringValue())) {
        violations.add(field, "duplicates page " + id.stringValue());
      } else if (!pageIds.contains(id.stringValue())) {
        violations.add(field, "references page " + id.stringValue() + ", which is not in pages");
      }
    }
    for (String pageId : pageIds) {
      if (!seen.contains(pageId)) {
        violations.add("pageOrder", "must list page " + pageId);
      }
    }
  }

  /** Invariants 2 and 3, plus the per-page element limit. */
  private static void checkElements(JsonNode elements, Set<String> pageIds, Violations violations) {
    if (elements == null || !elements.isObject()) {
      violations.add("elements", "must be an object");
      return;
    }
    Map<String, Integer> perPage = new HashMap<>();
    for (Map.Entry<String, JsonNode> entry : elements.properties()) {
      String key = entry.getKey();
      JsonNode element = entry.getValue();
      String field = "elements." + key;
      if (!element.isObject()) {
        violations.add(field, "must be an object");
        continue;
      }
      JsonNode id = element.get("id");
      if (id == null || !id.isString() || !id.stringValue().equals(key)) {
        violations.add(field + ".id", "must equal its key in elements");
      }
      JsonNode type = element.get("type");
      if (type == null || !type.isString() || type.stringValue().isEmpty()) {
        violations.add(field + ".type", "must be a non-empty string");
      }
      JsonNode pageId = element.get("pageId");
      if (pageId == null || !pageId.isString() || !pageIds.contains(pageId.stringValue())) {
        violations.add(field + ".pageId", "must reference a page in pages");
      } else {
        perPage.merge(pageId.stringValue(), 1, Integer::sum);
      }
      checkGroup(element, field, elements, violations);
      if (violations.isFull()) {
        return;
      }
    }
    perPage.forEach((pageId, count) -> {
      if (count > CanvasSchema.MAX_ELEMENTS_PER_PAGE) {
        violations.add(
            "elements",
            "page "
                + pageId
                + " has more than "
                + CanvasSchema.MAX_ELEMENTS_PER_PAGE
                + " elements");
      }
    });
  }

  /** Invariant 2: a {@code groupId} references a {@code group} element on the same page. */
  private static void checkGroup(
      JsonNode element, String field, JsonNode elements, Violations violations) {
    JsonNode groupId = element.get("groupId");
    if (groupId == null || groupId.isNull()) {
      return;
    }
    JsonNode group = groupId.isString() ? elements.get(groupId.stringValue()) : null;
    boolean valid =
        group != null
            && group.isObject()
            && "group".equals(group.path("type").stringValue(null))
            && group.path("pageId").equals(element.path("pageId"));
    if (!valid) {
      violations.add(field + ".groupId", "must reference a group element on the same page");
    }
  }

  /** Collects up to {@link #MAX_REPORTED_ERRORS} field violations. */
  private static final class Violations {

    private final List<Map<String, String>> errors = new ArrayList<>();

    void add(String field, String message) {
      if (!isFull()) {
        errors.add(Map.of("field", field, "message", message));
      }
    }

    boolean isFull() {
      return errors.size() >= MAX_REPORTED_ERRORS;
    }

    void throwIfAny() {
      if (errors.isEmpty()) {
        return;
      }
      Map<String, String> first = errors.getFirst();
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          "The document is invalid: " + first.get("field") + " " + first.get("message") + ".",
          Map.of(ProblemTypes.ERRORS, List.copyOf(errors)));
    }
  }
}
