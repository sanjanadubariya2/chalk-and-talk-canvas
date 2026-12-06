package com.chalkandtalk.board.internal;

import static com.chalkandtalk.board.internal.DocumentViolation.pointer;

import com.networknt.schema.Error;
import com.networknt.schema.ExecutionConfig;
import com.networknt.schema.ExecutionContext;
import com.networknt.schema.ExecutionContextCustomizer;
import com.networknt.schema.OutputFormat;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaLocation;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import com.networknt.schema.path.NodePath;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The canonical canvas document JSON Schema ({@code contracts/canvas/canvas-document.schema.json},
 * AR-T2), validated with the networknt JSON Schema validator (draft 2020-12).
 *
 * <p>The build copies the contract file onto the classpath unchanged ({@code processResources} in
 * {@code build.gradle.kts}); {@code CanvasSchemaCopyTest} fails if the copy differs.
 *
 * <p>The validator's raw output is turned into a short list of {@link DocumentViolation}s:
 *
 * <ul>
 *   <li>A {@code oneOf} failure (the element union) is explained by the one branch that applies:
 *       the element is validated again against the branch whose {@code type} constant matches its
 *       {@code type}. The errors of the other six branches are noise and are dropped. An element
 *       with an unknown or missing {@code type} gets one error on {@code type}.
 *   <li>A failed nullable {@code anyOf} (such as {@code fill}) reports the errors of the non-null
 *       branch, or "must be of type object or null" if the value has the wrong type altogether.
 *   <li>Work and memory are bounded on hostile input: every nested error list keeps at most {@value
 *       #ERRORS_PER_LIST} entries, and evaluation stops once the root list holds {@value
 *       #ROOT_ERRORS}. Truncating a list that already holds errors cannot change the outcome,
 *       because the applicators in this schema ({@code anyOf}, {@code oneOf}) only test whether a
 *       branch produced any error.
 * </ul>
 */
final class CanvasJsonSchema {

  /** Classpath location of the copied contract file. */
  static final String RESOURCE = "contracts/canvas/canvas-document.schema.json";

  static final int ERRORS_PER_LIST = 20;
  static final int ROOT_ERRORS = 2_000;

  private static final ExecutionConfig EXECUTION_CONFIG =
      ExecutionConfig.builder().locale(Locale.ENGLISH).build();

  /** Evaluation-path segments after which a segment is a name, not a keyword. */
  private static final Set<String> NAME_CONTAINERS =
      Set.of("properties", "$defs", "patternProperties", "dependentSchemas");

  private static final class Holder {
    private static final CanvasJsonSchema INSTANCE = load();
  }

  private final JsonNode schemaNode;
  private final Schema schema;

  /** Sub-schemas by local reference, for example {@code #/$defs/ShapeElement}. */
  private final Map<String, Schema> definitions;

  private CanvasJsonSchema(JsonNode schemaNode, Schema schema, Map<String, Schema> definitions) {
    this.schemaNode = schemaNode;
    this.schema = schema;
    this.definitions = definitions;
  }

  /** The schema loaded from the classpath, once per JVM. */
  static CanvasJsonSchema shared() {
    return Holder.INSTANCE;
  }

  private static CanvasJsonSchema load() {
    String text;
    try (InputStream in = CanvasJsonSchema.class.getClassLoader().getResourceAsStream(RESOURCE)) {
      if (in == null) {
        throw new IllegalStateException(RESOURCE + " is not on the classpath");
      }
      text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException("Cannot read " + RESOURCE, e);
    }
    JsonNode node = JsonMapper.builder().build().readTree(text);
    String id = node.path("$id").stringValue(null);
    if (id == null) {
      throw new IllegalStateException(RESOURCE + " has no $id");
    }
    SchemaRegistry registry =
        SchemaRegistry.withDefaultDialect(
            SpecificationVersion.DRAFT_2020_12, builder -> builder.schemas(Map.of(id, text)));
    Schema root = registry.getSchema(SchemaLocation.of(id));
    // Resolve every $ref now, so a broken schema fails at startup rather than on the first save.
    root.initializeValidators();
    Map<String, Schema> definitions = new HashMap<>();
    for (String name : node.path("$defs").propertyNames()) {
      String ref = "#/$defs/" + name;
      Schema definition = registry.getSchema(SchemaLocation.of(id + ref));
      definition.initializeValidators();
      definitions.put(ref, definition);
    }
    return new CanvasJsonSchema(node, root, Map.copyOf(definitions));
  }

  /**
   * Validates {@code document} against the schema.
   *
   * @return at most {@code limit} violations; empty if the document is valid
   */
  List<DocumentViolation> validate(JsonNode document, int limit) {
    List<Error> errors = run(schema, document);
    if (errors.isEmpty()) {
      return List.of();
    }
    Report report = new Report(limit);
    explainAll(errors, schemaNode, "", 0, report);
    if (report.out.isEmpty()) {
      // Defensive: never accept a document that the schema rejected.
      Error first = errors.getFirst();
      report.add(pointerOf(first.getInstanceLocation()), first.getMessage());
    }
    return List.copyOf(report.out);
  }

  private static List<Error> run(Schema schema, JsonNode instance) {
    BoundedList root = new BoundedList(ROOT_ERRORS);
    try {
      return schema.validate(
          new BoundedContext(root),
          instance,
          OutputFormat.DEFAULT,
          (ExecutionContextCustomizer) null);
    } catch (EnoughErrors e) {
      // The document is invalid and there is enough to report: stop evaluating it.
      return root;
    }
  }

  /**
   * Explains {@code errors}, whose evaluation paths start at {@code evalRoot} and whose instance
   * locations are relative to {@code base}. Applicators before segment {@code from} have already
   * been handled by the caller.
   */
  private void explainAll(
      List<Error> errors, JsonNode evalRoot, String base, int from, Report report) {
    Set<String> handledGroups = new HashSet<>();
    for (Error error : errors) {
      if (report.isFull()) {
        return;
      }
      NodePath path = error.getEvaluationPath();
      if (applicatorAt(path, "oneOf", from) >= 0) {
        // Branch errors of a oneOf: replaced by validating the matching branch (explainOneOf).
        continue;
      }
      int anyOf = applicatorAt(path, "anyOf", from);
      if (anyOf >= 0) {
        String group = prefix(path, anyOf + 1).toString();
        if (handledGroups.add(group)) {
          explainAnyOf(errors, group, anyOf, evalRoot, base, report);
        }
        continue;
      }
      explainOne(error, base, report);
    }
  }

  private void explainOne(Error error, String base, Report report) {
    String at = base + pointerOf(error.getInstanceLocation());
    switch (error.getKeyword()) {
      case "oneOf" -> explainOneOf(error, at, report);
      case "required" -> report.add(pointer(at, error.getProperty()), "is required");
      case "additionalProperties" -> report.add(pointer(at, error.getProperty()), "is not allowed");
      case "propertyNames" ->
          report.add(
              pointer(at, error.getProperty()),
              "key " + formatHint(error.getSchemaNode(), "is not valid"));
      case "pattern" -> report.add(at, formatHint(parentSchema(error), error.getMessage()));
      // JSON such as 1e400 parses to infinity, which the validator types as "unknown".
      case "type" ->
          report.add(
              at,
              isNonFinite(error.getInstanceNode())
                  ? "must be a finite number"
                  : error.getMessage());
      default -> report.add(at, error.getMessage());
    }
  }

  /** Explains a oneOf failure by validating the instance against the branch that applies. */
  private void explainOneOf(Error error, String at, Report report) {
    JsonNode instance = error.getInstanceNode();
    JsonNode branches = error.getSchemaNode();
    List<JsonNode> candidates = new ArrayList<>();
    List<String> discriminators = new ArrayList<>();
    Set<String> types = new LinkedHashSet<>();
    for (JsonNode branch : branches) {
      JsonNode resolved = resolve(branch);
      String type = resolved.path("type").stringValue(null);
      if (type != null) {
        types.add(type);
      }
      String constant = resolved.path("properties").path("type").path("const").stringValue(null);
      if (constant != null) {
        discriminators.add(constant);
      }
      boolean typeMatches = type == null || matchesType(type, instance);
      boolean constantMatches =
          constant == null || constant.equals(instance.path("type").stringValue(null));
      if (typeMatches && constantMatches) {
        candidates.add(branch);
      }
    }
    if (candidates.size() == 1) {
      String ref = candidates.getFirst().path("$ref").stringValue(null);
      Schema branch = ref == null ? null : definitions.get(ref);
      if (branch != null) {
        int before = report.out.size();
        explainAll(run(branch, instance), resolve(candidates.getFirst()), at, 0, report);
        if (report.out.size() > before) {
          return;
        }
      }
    }
    if (candidates.isEmpty() && instance.isObject() && discriminators.size() == branches.size()) {
      report.add(pointer(at, "type"), "must be one of: " + String.join(", ", discriminators));
    } else if (candidates.isEmpty() && !types.isEmpty()) {
      report.add(at, "must be of type " + String.join(" or ", types));
    } else {
      report.add(at, error.getMessage());
    }
  }

  /**
   * Explains a failed anyOf (networknt reports only the branch errors, not the anyOf itself).
   * Errors of a {@code {"type": "null"}} branch are dropped; if the value also has the wrong type
   * for the other branches, one "must be of type ..." error replaces them.
   */
  private void explainAnyOf(
      List<Error> errors, String group, int anyOf, JsonNode evalRoot, String base, Report report) {
    JsonNode branches = schemaAt(evalRoot, errors, group, anyOf);
    Set<Integer> nullBranches = new HashSet<>();
    Set<String> types = new LinkedHashSet<>();
    for (int i = 0; i < branches.size(); i++) {
      String type = resolve(branches.get(i)).path("type").stringValue(null);
      if (type != null) {
        types.add(type);
      }
      if ("null".equals(type)) {
        nullBranches.add(i);
      }
    }
    List<Error> members = new ArrayList<>();
    String valueLocation = null;
    for (Error error : errors) {
      NodePath path = error.getEvaluationPath();
      if (path.getNameCount() <= anyOf + 2 || !prefix(path, anyOf + 1).toString().equals(group)) {
        continue;
      }
      Object branch = path.getElement(anyOf + 1);
      if (branch instanceof Integer index && nullBranches.contains(index)) {
        valueLocation = pointerOf(error.getInstanceLocation());
      } else {
        members.add(error);
      }
    }
    if (valueLocation != null) {
      String location = valueLocation;
      boolean wrongType =
          members.stream()
              .anyMatch(e ->
                  "type".equals(e.getKeyword())
                      && pointerOf(e.getInstanceLocation()).equals(location));
      if (wrongType || members.isEmpty()) {
        report.add(base + location, "must be of type " + String.join(" or ", types));
        return;
      }
    }
    explainAll(members, evalRoot, base, anyOf + 2, report);
  }

  /** The schema node at {@code path} (up to segment {@code end}), following {@code $ref}s. */
  private JsonNode schemaAt(JsonNode evalRoot, List<Error> errors, String group, int end) {
    NodePath path = null;
    for (Error error : errors) {
      NodePath candidate = error.getEvaluationPath();
      if (candidate.getNameCount() > end && prefix(candidate, end + 1).toString().equals(group)) {
        path = candidate;
        break;
      }
    }
    JsonNode current = evalRoot;
    for (int i = 0; path != null && i <= end; i++) {
      Object segment = path.getElement(i);
      if ("$ref".equals(segment) && !isName(path, i)) {
        current = resolve(current);
      } else if (segment instanceof Integer index) {
        current = current.path(index);
      } else {
        current = current.path(String.valueOf(segment));
      }
    }
    return current;
  }

  /** Follows local {@code $ref}s ({@code #/...}) within the schema document. */
  private JsonNode resolve(JsonNode node) {
    JsonNode current = node;
    for (int hops = 0; hops < 16; hops++) {
      String ref = current.path("$ref").stringValue(null);
      if (ref == null || !ref.startsWith("#")) {
        return current;
      }
      current = schemaNode.at(ref.substring(1));
    }
    return current;
  }

  /** The schema object that holds the keyword that failed, for example the one with a pattern. */
  private JsonNode parentSchema(Error error) {
    SchemaLocation location = error.getSchemaLocation();
    NodePath fragment = location == null ? null : location.getFragment();
    if (fragment == null || fragment.getParent() == null) {
      return schemaNode;
    }
    return schemaNode.at(pointerOf(fragment.getParent()));
  }

  /** A readable message for a value or key whose schema declares a {@code format}. */
  private static String formatHint(JsonNode schemaObject, String fallback) {
    return switch (schemaObject.path("format").stringValue("")) {
      case "uuid" -> "must be a UUID";
      case "date-time" -> "must be an RFC 3339 date-time with a time zone";
      default -> fallback;
    };
  }

  private static boolean matchesType(String type, JsonNode node) {
    return switch (type) {
      case "object" -> node.isObject();
      case "array" -> node.isArray();
      case "string" -> node.isString();
      case "number" -> node.isNumber();
      case "integer" -> node.isNumber() && isWhole(node);
      case "boolean" -> node.isBoolean();
      case "null" -> node.isNull();
      default -> true;
    };
  }

  private static boolean isNonFinite(JsonNode node) {
    return node != null && node.isNumber() && !Double.isFinite(node.doubleValue());
  }

  private static boolean isWhole(JsonNode number) {
    double value = number.doubleValue();
    return Double.isFinite(value) && value == Math.rint(value);
  }

  /**
   * Index of the first {@code keyword} applicator in {@code path} at or after {@code from}, not
   * counting the error's own keyword (the last segment); {@code -1} if there is none.
   */
  private static int applicatorAt(NodePath path, String keyword, int from) {
    int last = path.getNameCount() - 1;
    for (int i = from; i < last; i++) {
      if (keyword.equals(path.getElement(i)) && !isName(path, i)) {
        return i;
      }
    }
    return -1;
  }

  /** Whether segment {@code i} is a property or definition name rather than a keyword. */
  private static boolean isName(NodePath path, int i) {
    return i > 0 && NAME_CONTAINERS.contains(String.valueOf(path.getElement(i - 1)));
  }

  /** The first {@code count} segments of {@code path}. */
  private static NodePath prefix(NodePath path, int count) {
    NodePath result = path;
    for (int i = path.getNameCount(); i > count; i--) {
      result = result.getParent();
    }
    return result;
  }

  /** RFC 6901 JSON Pointer of a validator path. */
  static String pointerOf(NodePath path) {
    String result = "";
    if (path == null) {
      return result;
    }
    for (int i = 0; i < path.getNameCount(); i++) {
      result = pointer(result, path.getElement(i));
    }
    return result;
  }

  /** Distinct violations, at most {@code limit}. */
  private static final class Report {

    private final int limit;
    private final Set<DocumentViolation> out = new LinkedHashSet<>();

    Report(int limit) {
      this.limit = limit;
    }

    void add(String field, String message) {
      if (!isFull()) {
        out.add(new DocumentViolation(field, message));
      }
    }

    boolean isFull() {
      return out.size() >= limit;
    }
  }

  /** Error lists are capped so that hostile documents cannot exhaust memory. */
  private static final class BoundedContext extends ExecutionContext {

    BoundedContext(BoundedList root) {
      super(EXECUTION_CONFIG);
      setErrors(root);
    }

    @Override
    public void addError(Error error) {
      List<Error> errors = getErrors();
      if (errors instanceof BoundedList || errors.size() < ERRORS_PER_LIST) {
        super.addError(error);
      }
    }
  }

  /**
   * The root error list: once it holds {@code capacity} errors, evaluation stops, which bounds the
   * work spent on a hostile document as well as the memory.
   */
  private static final class BoundedList extends ArrayList<Error> {

    private final int capacity;

    BoundedList(int capacity) {
      this.capacity = capacity;
    }

    @Override
    public boolean add(Error error) {
      if (size() >= capacity) {
        throw new EnoughErrors();
      }
      return super.add(error);
    }

    @Override
    public boolean addAll(Collection<? extends Error> errors) {
      for (Error error : errors) {
        add(error);
      }
      return !errors.isEmpty();
    }
  }

  /** Thrown by {@link BoundedList} to end the evaluation early. */
  private static final class EnoughErrors extends RuntimeException {

    EnoughErrors() {
      super(null, null, false, false);
    }
  }
}
