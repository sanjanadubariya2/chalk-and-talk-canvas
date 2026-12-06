package com.chalkandtalk.board.internal;

import static com.chalkandtalk.board.CanvasFixtures.BOARD_ID;
import static com.chalkandtalk.board.CanvasFixtures.PAGE_2_ID;
import static com.chalkandtalk.board.CanvasFixtures.PAGE_ID;
import static com.chalkandtalk.board.CanvasFixtures.element;
import static com.chalkandtalk.board.CanvasFixtures.everyElementType;
import static com.chalkandtalk.board.CanvasFixtures.json;
import static com.chalkandtalk.board.CanvasFixtures.schemaDocExample;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.chalkandtalk.board.CanvasFixtures;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Unit tests of the full save-time validation: the canonical JSON Schema (A3-T3b) and the rules it
 * cannot express. Documents are built from {@link CanvasFixtures} (test data only).
 */
class CanvasDocumentValidatorTest {

  private static final UUID BOARD = UUID.fromString(BOARD_ID);

  private static final String META =
      "\"meta\":{\"createdAt\":\"2026-11-21T10:00:00Z\",\"updatedAt\":\"2026-11-21T10:05:00Z\"}";

  private final CanvasDocumentValidator validator = new CanvasDocumentValidator();

  /** A field error as reported in {@code errors[]}. */
  record FieldError(String field, String message) {}

  private void assertValid(JsonNode document) {
    assertThatCode(() -> validate(json(document))).doesNotThrowAnyException();
  }

  private void validate(String json) {
    validator.validate(validator.parse(json.getBytes(StandardCharsets.UTF_8)), BOARD);
  }

  private ApiException failure(String json) {
    ApiException ex = catchThrowableOfType(ApiException.class, () -> validate(json));
    assertThat(ex).as("expected a validation failure").isNotNull();
    assertThat(ex.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
    return ex;
  }

  @SuppressWarnings("unchecked")
  private List<FieldError> errors(String json) {
    ApiException ex = failure(json);
    assertThat(ex.status()).isEqualTo(HttpStatus.BAD_REQUEST);
    return ((List<Map<String, String>>) ex.properties().get(ProblemTypes.ERRORS))
        .stream().map(e -> new FieldError(e.get("field"), e.get("message"))).toList();
  }

  private List<FieldError> errors(JsonNode document) {
    return errors(json(document));
  }

  private static ObjectNode mutate(Consumer<ObjectNode> change) {
    ObjectNode doc = everyElementType();
    change.accept(doc);
    return doc;
  }

  /** JSON Pointer of a member of the fixture element with role {@code role}. */
  private static String at(String role, String member) {
    return "/elements/"
        + CanvasFixtures.ELEMENTS.get(role)
        + (member.isEmpty() ? "" : "/" + member);
  }

  private static Arguments invalid(
      String name, Consumer<ObjectNode> change, String field, String message) {
    return Arguments.of(name, change, field, message);
  }

  // ---------------------------------------------------------------- valid documents

  @Test
  void canonicalExampleFromTheSchemaDocIsValid() {
    assertValid(schemaDocExample());
  }

  @Test
  void documentWithEveryElementTypeIsValid() {
    assertValid(everyElementType());
  }

  @Test
  void fixtureCoversEveryElementTypeOfTheSchema() throws IOException {
    JsonNode schema =
        CanvasFixtures.JSON.readTree(
            Files.readString(Path.of(System.getProperty("canvasSchema.contractFile"))));
    Set<String> schemaTypes = new TreeSet<>();
    for (JsonNode branch : schema.at("/$defs/Element/oneOf")) {
      String definition = branch.get("$ref").stringValue().substring(1);
      schemaTypes.add(schema.at(definition + "/properties/type/const").stringValue());
    }
    Set<String> fixtureTypes = new TreeSet<>();
    everyElementType().get("elements").forEach(e -> fixtureTypes.add(e.get("type").stringValue()));
    assertThat(fixtureTypes).isEqualTo(schemaTypes).hasSize(7);
  }

  @Test
  void initialDocumentShapeWrittenByTheBackendIsValid() {
    ObjectNode doc = schemaDocExample();
    doc.putObject("elements");
    ObjectNode page = (ObjectNode) doc.get("pages").get(PAGE_ID);
    page.put("title", "");
    page.putObject("background").put("color", "#FFFFFF").put("pattern", "none");
    doc.putObject("meta")
        .put("createdAt", "2026-12-06T07:28:43.123456Z")
        .put("updatedAt", "2026-12-06T07:28:43.123456Z");
    assertValid(doc);
  }

  @Test
  void customDataIsOpaque() {
    assertValid(mutate(d -> element(d, "custom").put("data", "anything at all")));
    assertValid(mutate(d -> element(d, "custom").putNull("data")));
  }

  @Test
  void schemaVersionWrittenAsOnePointZeroIsVersionOne() {
    assertValid(
        CanvasFixtures.JSON.readTree(
            json(schemaDocExample()).replace("\"schemaVersion\":1", "\"schemaVersion\":1.0")));
  }

  // ---------------------------------------------------------------- invalid elements, every type

  static Stream<Arguments> invalidElements() {
    return Stream.of(
        // ElementBase, shared by every type
        invalid(
            "opacity above 1",
            d -> element(d, "image").put("opacity", 1.5),
            at("image", "opacity"),
            "must have a maximum value of 1"),
        invalid(
            "locked not boolean",
            d -> element(d, "group").put("locked", "no"),
            at("group", "locked"),
            "string found, boolean expected"),
        invalid(
            "empty index",
            d -> element(d, "text").put("index", ""),
            at("text", "index"),
            "must be at least 1 characters long"),
        invalid(
            "pageId not a UUID",
            d -> element(d, "custom").put("pageId", "page-1"),
            at("custom", "pageId"),
            "must be a UUID"),
        invalid(
            "missing rotation",
            d -> element(d, "line").remove("rotation"),
            at("line", "rotation"),
            "is required"),
        invalid(
            "unknown type",
            d -> element(d, "stroke").put("type", "blob"),
            at("stroke", "type"),
            "must be one of: stroke, shape, line, text, image, group, custom"),
        invalid(
            "missing type",
            d -> element(d, "stroke").remove("type"),
            at("stroke", "type"),
            "must be one of: stroke, shape, line, text, image, group, custom"),
        invalid(
            "element not an object",
            d -> ((ObjectNode) d.get("elements")).put(CanvasFixtures.ELEMENTS.get("line"), 1),
            at("line", ""),
            "must be of type object"),
        // stroke
        invalid(
            "stroke tool",
            d -> element(d, "stroke").put("tool", "marker"),
            at("stroke", "tool"),
            "does not have a value in the enumeration [\"pen\", \"highlighter\"]"),
        invalid(
            "stroke colour",
            d -> element(d, "stroke").put("color", "#FFF"),
            at("stroke", "color"),
            "does not match the regex pattern ^#[0-9A-Fa-f]{6}$"),
        invalid(
            "stroke colour with a trailing newline",
            d -> element(d, "stroke").put("color", "#FFFFFF\n"),
            at("stroke", "color"),
            "does not match the regex pattern ^#[0-9A-Fa-f]{6}$"),
        invalid(
            "stroke size",
            d -> element(d, "stroke").put("size", 0.1),
            at("stroke", "size"),
            "must have a minimum value of 0.5"),
        invalid(
            "stroke point not a number",
            d -> ((ArrayNode) element(d, "stroke").get("points")).set(1, "1"),
            at("stroke", "points/1"),
            "string found, number expected"),
        invalid(
            "stroke points not triples",
            d -> ((ArrayNode) element(d, "stroke").get("points")).add(1),
            at("stroke", "points"),
            "must be [x, y, pressure] triples"),
        invalid(
            "stroke pressure",
            d -> ((ArrayNode) element(d, "stroke").get("points")).set(5, 1.5),
            at("stroke", "points/5"),
            "pressure must be 0..1"),
        invalid(
            "stroke extra member",
            d -> element(d, "stroke").put("width", 3),
            at("stroke", "width"),
            "is not allowed"),
        // shape
        invalid(
            "shape kind",
            d -> element(d, "polygon").put("shape", "hexagon"),
            at("polygon", "shape"),
            "does not have a value in the enumeration"),
        invalid(
            "shape width",
            d -> element(d, "ring").put("width", 0),
            at("ring", "width"),
            "must have an exclusive minimum value of 0"),
        invalid(
            "polygon without sides",
            d -> element(d, "polygon").remove("sides"),
            at("polygon", "sides"),
            "polygon shapes need sides (3..12)"),
        invalid(
            "polygon sides out of range",
            d -> element(d, "polygon").put("sides", 13),
            at("polygon", "sides"),
            "must have a maximum value of 12"),
        invalid(
            "sides on a sector",
            d -> element(d, "sector").put("sides", 5),
            at("sector", "sides"),
            "sides applies only to polygon"),
        invalid(
            "sweep on a ring",
            d -> element(d, "ring").put("sweep", 1),
            at("ring", "sweep"),
            "sweep applies only to sector"),
        invalid(
            "innerRatio on a sector",
            d -> element(d, "sector").put("innerRatio", 0.5),
            at("sector", "innerRatio"),
            "innerRatio applies only to ring"),
        invalid(
            "cornerRadius on a polygon",
            d -> element(d, "polygon").put("cornerRadius", 4),
            at("polygon", "cornerRadius"),
            "cornerRadius applies only to rounded-rectangle and sticky-note"),
        invalid(
            "ring innerRatio out of range",
            d -> element(d, "ring").put("innerRatio", 0.99),
            at("ring", "innerRatio"),
            "must have a maximum value of 0.95"),
        invalid(
            "fill colour",
            d -> element(d, "sector").putObject("fill").put("color", "blue"),
            at("sector", "fill/color"),
            "does not match the regex pattern ^#[0-9A-Fa-f]{6}$"),
        invalid(
            "fill of the wrong type",
            d -> element(d, "sector").put("fill", "#FFFFFF"),
            at("sector", "fill"),
            "must be of type object or null"),
        invalid(
            "stroke style width",
            d -> ((ObjectNode) element(d, "polygon").get("stroke")).put("width", 0),
            at("polygon", "stroke/width"),
            "must have an exclusive minimum value of 0"),
        invalid(
            "label run text",
            d ->
                ((ObjectNode) element(d, "sticky-note").at("/label/paragraphs/0/runs/0"))
                    .put("text", 1),
            at("sticky-note", "label/paragraphs/0/runs/0/text"),
            "integer found, string expected"),
        invalid(
            "label run with an HTML member",
            d ->
                ((ObjectNode) element(d, "sticky-note").at("/label/paragraphs/0/runs/0"))
                    .put("html", "<b>x</b>"),
            at("sticky-note", "label/paragraphs/0/runs/0/html"),
            "is not allowed"),
        // line
        invalid(
            "line with one point",
            d -> element(d, "line").putArray("points").add(0).add(0),
            at("line", "points"),
            "must have at least 4 items but found 2"),
        invalid(
            "line points not pairs",
            d -> ((ArrayNode) element(d, "line").get("points")).add(7),
            at("line", "points"),
            "must be [x, y] pairs"),
        invalid(
            "line arrow head",
            d -> element(d, "line").put("endArrow", "circle"),
            at("line", "endArrow"),
            "does not have a value in the enumeration"),
        invalid(
            "line stroke null",
            d -> element(d, "line").putNull("stroke"),
            at("line", "stroke"),
            "null found, object expected"),
        invalid(
            "measure unit",
            d -> ((ObjectNode) element(d, "line").get("measure")).put("unit", "ft"),
            at("line", "measure/unit"),
            "does not have a value in the enumeration [\"cm\", \"mm\", \"in\"]"),
        invalid(
            "measure decimals",
            d -> ((ObjectNode) element(d, "line").get("measure")).put("decimals", 3),
            at("line", "measure/decimals"),
            "must have a maximum value of 2"),
        // text
        invalid(
            "text font family",
            d -> element(d, "text").put("fontFamily", "comic"),
            at("text", "fontFamily"),
            "does not have a value in the enumeration"),
        invalid(
            "text font size",
            d -> element(d, "text").put("fontSize", 7),
            at("text", "fontSize"),
            "must have a minimum value of 8"),
        invalid(
            "text width zero",
            d -> element(d, "text-2").put("width", 0),
            at("text-2", "width"),
            "must have an exclusive minimum value of 0"),
        invalid(
            "text width string",
            d -> element(d, "text-2").put("width", "auto"),
            at("text-2", "width"),
            "must be of type number or null"),
        invalid(
            "empty handwriting style",
            d -> element(d, "text").put("handwritingStyle", ""),
            at("text", "handwritingStyle"),
            "must be at least 1 characters long"),
        invalid(
            "text align",
            d -> element(d, "text").put("align", "justify"),
            at("text", "align"),
            "does not have a value in the enumeration [\"left\", \"center\", \"right\"]"),
        // image
        invalid(
            "image asset ID",
            d -> element(d, "image").put("assetId", "photo.png"),
            at("image", "assetId"),
            "must be a UUID"),
        invalid(
            "image crop width",
            d -> ((ObjectNode) element(d, "image").get("crop")).put("width", 0),
            at("image", "crop/width"),
            "must have an exclusive minimum value of 0"),
        invalid(
            "image without crop",
            d -> element(d, "image").remove("crop"),
            at("image", "crop"),
            "is required"),
        // group
        invalid(
            "group with geometry",
            d -> element(d, "group").put("width", 10),
            at("group", "width"),
            "is not allowed"),
        // custom
        invalid(
            "custom type not namespaced",
            d -> element(d, "custom").put("customType", "PdfPage"),
            at("custom", "customType"),
            "does not match the regex pattern"),
        invalid(
            "custom version",
            d -> element(d, "custom").put("customVersion", 0),
            at("custom", "customVersion"),
            "must have a minimum value of 1"),
        invalid(
            "custom without data",
            d -> element(d, "custom").remove("data"),
            at("custom", "data"),
            "is required"));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("invalidElements")
  void rejectsInvalidElement(
      String name, Consumer<ObjectNode> change, String field, String message) {
    List<FieldError> errors = errors(mutate(change));
    assertThat(errors).hasSize(1);
    assertThat(errors.getFirst().field()).isEqualTo(field);
    assertThat(errors.getFirst().message()).startsWith(message);
  }

  // ---------------------------------------------------------------- envelope and pages

  static Stream<Arguments> invalidEnvelopes() {
    return Stream.of(
        invalid("missing pages", d -> d.remove("pages"), "/pages", "is required"),
        invalid("missing meta", d -> d.remove("meta"), "/meta", "is required"),
        invalid("unknown root member", d -> d.put("viewport", 1), "/viewport", "is not allowed"),
        invalid(
            "boardId not a UUID", d -> d.put("boardId", "board-1"), "/boardId", "must be a UUID"),
        invalid(
            "empty pageOrder",
            d -> d.putArray("pageOrder"),
            "/pageOrder",
            "must have at least 1 items but found 0"),
        invalid(
            "meta date",
            d -> ((ObjectNode) d.get("meta")).put("updatedAt", "2026-11-21 10:00"),
            "/meta/updatedAt",
            "must be an RFC 3339 date-time with a time zone"),
        invalid(
            "page key not a UUID",
            d -> ((ObjectNode) d.get("pages")).putObject("p1"),
            "/pages/p1",
            "key must be a UUID"),
        invalid(
            "background pattern",
            d -> ((ObjectNode) d.at("/pages/" + PAGE_ID + "/background")).put("pattern", "hex"),
            "/pages/" + PAGE_ID + "/background/pattern",
            "does not have a value in the enumeration"),
        invalid(
            "pattern spacing",
            d -> ((ObjectNode) d.at("/pages/" + PAGE_ID + "/background")).put("patternSpacing", 4),
            "/pages/" + PAGE_ID + "/background/patternSpacing",
            "must have a minimum value of 8"),
        invalid(
            "page title too long",
            d -> ((ObjectNode) d.at("/pages/" + PAGE_ID)).put("title", "x".repeat(201)),
            "/pages/" + PAGE_ID + "/title",
            "must be at most 200 characters long"),
        invalid(
            "schemaVersion as a string",
            d -> d.put("schemaVersion", "1"),
            "/schemaVersion",
            "string found, number expected"),
        invalid(
            "fractional schemaVersion",
            d -> d.put("schemaVersion", 1.5),
            "/schemaVersion",
            "must be the constant value '1'"),
        invalid(
            "missing schemaVersion",
            d -> d.remove("schemaVersion"),
            "/schemaVersion",
            "is required"));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("invalidEnvelopes")
  void rejectsInvalidEnvelope(
      String name, Consumer<ObjectNode> change, String field, String message) {
    List<FieldError> errors = errors(mutate(change));
    assertThat(errors.getFirst().field()).isEqualTo(field);
    assertThat(errors.getFirst().message()).startsWith(message);
  }

  @Test
  void rejectsNonObjectRoot() {
    assertThat(errors("[]")).containsExactly(new FieldError("", "must be a JSON object"));
  }

  @Test
  void enforcesPageLimitThroughTheSchema() {
    ObjectNode doc = schemaDocExample();
    doc.putObject("elements");
    ObjectNode pages = doc.putObject("pages");
    ArrayNode order = doc.putArray("pageOrder");
    for (int i = 0; i <= CanvasSchema.MAX_PAGES; i++) {
      String id = UUID.randomUUID().toString();
      ObjectNode page = pages.putObject(id).put("id", id).put("title", "");
      page.putObject("background").put("color", "#FFFFFF").put("pattern", "none");
      order.add(id);
    }
    assertThat(errors(doc))
        .extracting(FieldError::field)
        .containsExactlyInAnyOrder("/pages", "/pageOrder");
  }

  // ---------------------------------------------------------------- schemaVersion (422)

  @Test
  @SuppressWarnings("unchecked")
  void unsupportedSchemaVersionIs422EvenIfTheRestIsInvalid() {
    for (int version : new int[] {0, 2, 99}) {
      ObjectNode doc = mutate(d -> d.put("schemaVersion", version).put("elements", "broken"));
      ApiException ex = failure(json(doc));
      assertThat(ex.status()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
      assertThat(ex.properties()).containsEntry("supportedSchemaVersion", 1);
      assertThat((List<Map<String, String>>) ex.properties().get(ProblemTypes.ERRORS))
          .extracting(e -> e.get("field"))
          .containsExactly("/schemaVersion");
    }
  }

  // ---------------------------------------------------------------- invariants

  @Test
  void boardIdMustMatchTheBoardBeingSaved() {
    assertThat(errors(mutate(d -> d.put("boardId", UUID.randomUUID().toString()))))
        .containsExactly(new FieldError("/boardId", "must equal the ID of the board being saved"));
  }

  @Test
  void invariant1PageOrderListsExactlyThePages() {
    assertThat(errors(mutate(d -> ((ArrayNode) d.get("pageOrder")).add(PAGE_ID))))
        .containsExactly(new FieldError("/pageOrder/2", "duplicates page " + PAGE_ID));
    String stranger = UUID.randomUUID().toString();
    assertThat(errors(mutate(d -> ((ArrayNode) d.get("pageOrder")).set(1, stranger))))
        .containsExactly(
            new FieldError("/pageOrder/1", "page " + stranger + " is not in pages"),
            new FieldError("/pageOrder", "must list page " + PAGE_2_ID));
  }

  @Test
  void pageKeyMustEqualPageId() {
    assertThat(errors(mutate(d -> ((ObjectNode) d.at("/pages/" + PAGE_2_ID)).put("id", PAGE_ID))))
        .containsExactly(
            new FieldError("/pages/" + PAGE_2_ID + "/id", "must equal its key in pages"));
  }

  @Test
  void invariant2ElementPageMustExist() {
    String missing = UUID.randomUUID().toString();
    assertThat(errors(mutate(d -> element(d, "line").put("pageId", missing))))
        .containsExactly(
            new FieldError(at("line", "pageId"), "page " + missing + " does not exist"));
  }

  @Test
  void invariant2GroupIdMustReferenceAGroupOnTheSamePageWithoutNesting() {
    String missing = UUID.randomUUID().toString();
    assertThat(errors(mutate(d -> element(d, "text").put("groupId", missing))))
        .containsExactly(
            new FieldError(at("text", "groupId"), missing + " is not a group element"));

    String notAGroup = CanvasFixtures.ELEMENTS.get("polygon");
    assertThat(errors(mutate(d -> element(d, "text").put("groupId", notAGroup))))
        .containsExactly(
            new FieldError(at("text", "groupId"), notAGroup + " is not a group element"));

    String group = CanvasFixtures.ELEMENTS.get("group");
    assertThat(errors(mutate(d -> element(d, "custom").put("groupId", group))))
        .containsExactly(new FieldError(at("custom", "groupId"), "the group is on another page"));

    String inner = UUID.randomUUID().toString();
    assertThat(
            errors(
                mutate(d -> {
                  ObjectNode nested = element(d, "group").deepCopy();
                  nested.put("id", inner).put("index", "b0").put("groupId", group);
                  ((ObjectNode) d.get("elements")).set(inner, nested);
                })))
        .containsExactly(
            new FieldError("/elements/" + inner + "/groupId", "groups do not nest in v1"));
  }

  @Test
  void invariant3ElementKeyMustEqualId() {
    assertThat(errors(mutate(d -> element(d, "image").put("id", UUID.randomUUID().toString()))))
        .containsExactly(new FieldError(at("image", "id"), "must equal its key in elements"));
  }

  @Test
  void invariant4IndexIsUniquePerPage() {
    assertThat(errors(mutate(d -> element(d, "line").put("index", "a1"))))
        .containsExactly(
            new FieldError(at("line", "index"), "index a1 is already used on this page"));
    // The same index on another page is fine.
    assertValid(mutate(d -> element(d, "custom").put("index", "a2")));
  }

  @Test
  void enforcesElementsPerPageLimit() {
    ObjectNode doc = schemaDocExample();
    ObjectNode elements = doc.putObject("elements");
    for (int i = 0; i <= CanvasSchema.MAX_ELEMENTS_PER_PAGE; i++) {
      String id = UUID.randomUUID().toString();
      elements
          .putObject(id)
          .put("id", id)
          .put("type", "group")
          .put("pageId", PAGE_ID)
          .put("index", "a" + i)
          .put("x", 0)
          .put("y", 0)
          .put("rotation", 0)
          .put("opacity", 1)
          .put("locked", false);
    }
    assertThat(errors(doc))
        .containsExactly(
            new FieldError("/pages/" + PAGE_ID, "has 10001 elements; at most 10000 are allowed"));
  }

  @Test
  void numbersMustBeFiniteOutsideCustomData() {
    String doc = json(everyElementType());
    String x = "\"x\":120,\"y\":80";
    assertThat(doc).contains(x);
    assertThat(errors(doc.replace(x, "\"x\":1e400,\"y\":80")))
        .containsExactly(new FieldError(at("stroke", "x"), "must be a finite number"));
    assertThat(doc).contains("\"pageNumber\":3");
    assertValid(
        CanvasFixtures.JSON.readTree(doc.replace("\"pageNumber\":3", "\"pageNumber\":1e400")));
  }

  // ---------------------------------------------------------------- reporting

  @Test
  void reportsAtMostTwentyErrors() {
    List<FieldError> errors =
        errors(
            mutate(d -> {
              for (int i = 0; i < 50; i++) {
                String id = UUID.randomUUID().toString();
                ((ObjectNode) d.get("elements")).putObject(id).put("id", id).put("type", "group");
              }
            }));
    assertThat(errors).hasSize(CanvasDocumentValidator.MAX_REPORTED_ERRORS);
  }

  @Test
  void hostileDocumentIsRejectedQuicklyWithFewErrors() {
    StringBuilder doc = new StringBuilder();
    doc.append("{\"schemaVersion\":1,\"boardId\":\"")
        .append(BOARD_ID)
        .append("\",\"pages\":{},\"pageOrder\":[\"")
        .append(PAGE_ID)
        .append("\"],")
        .append(META)
        .append(",\"elements\":{");
    for (int i = 0; i < 380_000; i++) {
      doc.append(i == 0 ? "" : ",").append("\"k").append(i).append("\":{}");
    }
    doc.append("}}");
    assertThat(doc.length()).isGreaterThan(4_000_000).isLessThan(CanvasSchema.MAX_DOCUMENT_BYTES);

    long start = System.nanoTime();
    List<FieldError> errors = errors(doc.toString());
    long millis = (System.nanoTime() - start) / 1_000_000;

    assertThat(errors).hasSize(CanvasDocumentValidator.MAX_REPORTED_ERRORS);
    assertThat(errors.getFirst()).isEqualTo(new FieldError("/elements/k0", "key must be a UUID"));
    assertThat(millis).as("validation time in ms").isLessThan(20_000);
  }

  @Test
  void fieldsAreEscapedJsonPointers() {
    assertThat(errors(mutate(d -> ((ObjectNode) d.get("pages")).putObject("a/b~c"))).getFirst())
        .isEqualTo(new FieldError("/pages/a~1b~0c", "key must be a UUID"));
  }

  @Test
  void detailNamesTheFirstViolation() {
    ApiException ex = failure(json(mutate(d -> element(d, "stroke").put("tool", "marker"))));
    assertThat(ex.getMessage())
        .startsWith("The document is invalid: " + at("stroke", "tool") + " does not have a value");
  }

  @Test
  void rejectsDuplicateKeysAndTrailingGarbage() {
    ApiException duplicate =
        catchThrowableOfType(
            ApiException.class,
            () -> validator.parse("{\"a\":1,\"a\":2}".getBytes(StandardCharsets.UTF_8)));
    assertThat(duplicate.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
    ApiException trailing =
        catchThrowableOfType(
            ApiException.class, () -> validator.parse("{} {}".getBytes(StandardCharsets.UTF_8)));
    assertThat(trailing.code()).isEqualTo(ErrorCode.VALIDATION_FAILED);
  }
}
