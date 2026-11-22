package com.chalkandtalk.board.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class CanvasDocumentValidatorTest {

  private final CanvasDocumentValidator validator = new CanvasDocumentValidator();
  private final UUID boardId = UUID.randomUUID();
  private final String page = "p1";

  private String doc(String pages, String pageOrder, String elements) {
    return """
    {"schemaVersion":1,"boardId":"%s","pages":%s,"pageOrder":%s,"elements":%s,"meta":{}}
    """
        .formatted(boardId, pages, pageOrder, elements);
  }

  private String onePage(String elements) {
    return doc("{\"p1\":{\"id\":\"p1\"}}", "[\"p1\"]", elements);
  }

  private static String el(String id, String type, String pageId, String extra) {
    return "\"%s\":{\"id\":\"%s\",\"type\":\"%s\",\"pageId\":\"%s\"%s}"
        .formatted(id, id, type, pageId, extra);
  }

  private void valid(String json) {
    assertThatCode(() -> validator.validate(validator.parse(bytes(json)), boardId))
        .doesNotThrowAnyException();
  }

  @SuppressWarnings("unchecked")
  private List<String> invalidFields(String json) {
    ApiException ex =
        catchThrowableOfType(
            ApiException.class, () -> validator.validate(validator.parse(bytes(json)), boardId));
    assertThat(ex).as("expected a validation failure").isNotNull();
    assertThat(ex.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
    assertThat(ex.status()).isEqualTo(HttpStatus.BAD_REQUEST);
    return ((List<Map<String, String>>) ex.properties().get(ProblemTypes.ERRORS))
        .stream().map(e -> e.get("field")).toList();
  }

  private static byte[] bytes(String s) {
    return s.getBytes(StandardCharsets.UTF_8);
  }

  @Test
  void acceptsAValidDocumentWithGroups() {
    valid(
        onePage(
            "{"
                + el("g1", "group", "p1", "")
                + ","
                + el("s1", "stroke", "p1", ",\"groupId\":\"g1\"")
                + ","
                + el("c1", "custom", "p1", ",\"data\":{\"anything\":[1,2]}")
                + "}"));
  }

  @Test
  void rejectsNonObjectRoot() {
    assertThat(invalidFields("[]")).containsExactly("document");
  }

  @Test
  void missingSchemaVersionIs400ButWrongVersionIs422() {
    assertThat(invalidFields(onePage("{}").replace("\"schemaVersion\":1,", "")))
        .containsExactly("schemaVersion");

    ApiException ex =
        catchThrowableOfType(
            ApiException.class,
            () ->
                validator.validate(
                    validator.parse(
                        bytes(onePage("{}").replace("\"schemaVersion\":1", "\"schemaVersion\":0"))),
                    boardId));
    assertThat(ex.status()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
  }

  @Test
  void boardIdMustMatch() {
    assertThat(
            invalidFields(onePage("{}").replace(boardId.toString(), UUID.randomUUID().toString())))
        .containsExactly("boardId");
  }

  @Test
  void invariant1PageOrderMustListExactlyThePages() {
    assertThat(invalidFields(doc("{\"p1\":{}}", "[]", "{}"))).containsExactly("pageOrder");
    assertThat(invalidFields(doc("{\"p1\":{}}", "[\"p1\",\"p1\"]", "{}")))
        .containsExactly("pageOrder[1]");
    assertThat(invalidFields(doc("{\"p1\":{}}", "[\"p1\",\"p2\"]", "{}")))
        .containsExactly("pageOrder[1]");
    assertThat(invalidFields(doc("{\"p1\":{},\"p2\":{}}", "[\"p1\"]", "{}")))
        .containsExactly("pageOrder");
  }

  @Test
  void invariant2ElementPageAndGroupMustExist() {
    assertThat(invalidFields(onePage("{" + el("s1", "stroke", "nope", "") + "}")))
        .containsExactly("elements.s1.pageId");
    assertThat(
            invalidFields(
                onePage("{" + el("s1", "stroke", "p1", ",\"groupId\":\"missing\"") + "}")))
        .containsExactly("elements.s1.groupId");
    // groupId must point to a "group" element...
    assertThat(
            invalidFields(
                onePage(
                    "{"
                        + el("s0", "shape", "p1", "")
                        + ","
                        + el("s1", "stroke", "p1", ",\"groupId\":\"s0\"")
                        + "}")))
        .containsExactly("elements.s1.groupId");
    // ...on the same page.
    String twoPages =
        doc(
            "{\"p1\":{},\"p2\":{}}",
            "[\"p1\",\"p2\"]",
            "{"
                + el("g1", "group", "p2", "")
                + ","
                + el("s1", "stroke", "p1", ",\"groupId\":\"g1\"")
                + "}");
    assertThat(invalidFields(twoPages)).containsExactly("elements.s1.groupId");
  }

  @Test
  void invariant3ElementKeyMustEqualId() {
    assertThat(
            invalidFields(
                onePage("{\"k\":{\"id\":\"other\",\"type\":\"stroke\",\"pageId\":\"p1\"}}")))
        .containsExactly("elements.k.id");
  }

  @Test
  void requiresEnvelopeMembers() {
    assertThat(invalidFields("{\"schemaVersion\":1,\"boardId\":\"" + boardId + "\"}"))
        .containsExactly("pages", "pageOrder", "elements");
  }

  @Test
  void enforcesPageLimit() {
    int count = CanvasSchema.MAX_PAGES + 1;
    String pages =
        IntStream.range(0, count)
            .mapToObj(i -> "\"p" + i + "\":{}")
            .collect(Collectors.joining(",", "{", "}"));
    String order =
        IntStream.range(0, count)
            .mapToObj(i -> "\"p" + i + "\"")
            .collect(Collectors.joining(",", "[", "]"));
    assertThat(invalidFields(doc(pages, order, "{}"))).containsExactly("pages");
  }

  @Test
  void enforcesElementsPerPageLimit() {
    String elements =
        IntStream.range(0, CanvasSchema.MAX_ELEMENTS_PER_PAGE + 1)
            .mapToObj(i -> el("e" + i, "stroke", "p1", ""))
            .collect(Collectors.joining(",", "{", "}"));
    assertThat(invalidFields(onePage(elements))).containsExactly("elements");
  }

  @Test
  void reportsAtMostTwentyErrors() {
    String elements =
        IntStream.range(0, 50)
            .mapToObj(i -> el("e" + i, "stroke", "nope", ""))
            .collect(Collectors.joining(",", "{", "}"));
    assertThat(invalidFields(onePage(elements)))
        .hasSize(CanvasDocumentValidator.MAX_REPORTED_ERRORS);
  }

  @Test
  void rejectsDuplicateKeysAndTrailingGarbage() {
    ApiException duplicate =
        catchThrowableOfType(ApiException.class, () -> validator.parse(bytes("{\"a\":1,\"a\":2}")));
    assertThat(duplicate.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
    ApiException trailing =
        catchThrowableOfType(ApiException.class, () -> validator.parse(bytes("{} {}")));
    assertThat(trailing.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
  }
}
