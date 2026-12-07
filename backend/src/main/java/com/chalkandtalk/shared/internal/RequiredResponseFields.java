package com.chalkandtalk.shared.internal;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.media.Schema;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.springdoc.core.customizers.OpenApiCustomizer;

/**
 * Marks every property of a response schema as {@code required} (CR-A1-9).
 *
 * <p>Response bodies are records serialised by Jackson with the default inclusion, so every
 * component is always written: a value that can be absent is written as {@code null} and is
 * declared nullable on its component ({@code @Schema(nullable = true)}). Without a {@code required}
 * list, generated TypeScript types made every field optional. This customizer finds the component
 * schemas reachable from response bodies (following {@code $ref}s through properties, array items,
 * compositions and maps) and lists all their properties as required. It changes only the
 * documentation, never the wire format.
 *
 * <p>Schemas that are also reachable from a request body or a parameter are left alone, because a
 * request may omit optional fields; none exist today, and a test guards that.
 */
// The swagger-models API exposes raw Schema types (Components.getSchemas, Schema.getAllOf).
@SuppressWarnings("rawtypes")
final class RequiredResponseFields implements OpenApiCustomizer {

  private static final String REF_PREFIX = "#/components/schemas/";

  @Override
  public void customise(OpenAPI openApi) {
    if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
      return;
    }
    Map<String, Schema> schemas = openApi.getComponents().getSchemas();
    Set<String> responses = new LinkedHashSet<>();
    Set<String> requests = new LinkedHashSet<>();
    for (PathItem path :
        nullSafe(openApi.getPaths() == null ? null : openApi.getPaths().values())) {
      for (Operation operation : path.readOperations()) {
        if (operation.getResponses() != null) {
          operation
              .getResponses()
              .values()
              .forEach(response -> collectContent(response.getContent(), responses));
        }
        if (operation.getRequestBody() != null) {
          collectContent(operation.getRequestBody().getContent(), requests);
        }
        if (operation.getParameters() != null) {
          operation.getParameters().forEach(parameter -> collect(parameter.getSchema(), requests));
        }
      }
    }
    Set<String> responseSchemas = closure(responses, schemas);
    responseSchemas.removeAll(closure(requests, schemas));
    for (String name : responseSchemas) {
      Schema<?> schema = schemas.get(name);
      if (schema != null && schema.getProperties() != null && !schema.getProperties().isEmpty()) {
        schema.setRequired(new ArrayList<>(new TreeSet<>(schema.getProperties().keySet())));
      }
    }
  }

  private static void collectContent(
      io.swagger.v3.oas.models.media.Content content, Set<String> into) {
    if (content != null) {
      content.values().forEach(mediaType -> collect(mediaType.getSchema(), into));
    }
  }

  /** Adds the component names {@code schema} refers to directly or through inline schemas. */
  private static void collect(Schema<?> schema, Set<String> into) {
    if (schema == null) {
      return;
    }
    if (schema.get$ref() != null && schema.get$ref().startsWith(REF_PREFIX)) {
      into.add(schema.get$ref().substring(REF_PREFIX.length()));
    }
    if (schema.getProperties() != null) {
      schema.getProperties().values().forEach(property -> collect(property, into));
    }
    collect(schema.getItems(), into);
    if (schema.getAdditionalProperties() instanceof Schema<?> additional) {
      collect(additional, into);
    }
    for (List<Schema> composed :
        List.of(
            nullSafe(schema.getAllOf()),
            nullSafe(schema.getOneOf()),
            nullSafe(schema.getAnyOf()))) {
      composed.forEach(part -> collect(part, into));
    }
  }

  /** {@code roots} plus every component they reach. */
  private static Set<String> closure(Set<String> roots, Map<String, Schema> schemas) {
    Set<String> seen = new LinkedHashSet<>(roots);
    Deque<String> pending = new ArrayDeque<>(roots);
    while (!pending.isEmpty()) {
      Set<String> reached = new LinkedHashSet<>();
      collect(schemas.get(pending.pop()), reached);
      for (String name : reached) {
        if (seen.add(name)) {
          pending.push(name);
        }
      }
    }
    return seen;
  }

  private static <T> List<T> nullSafe(Collection<T> values) {
    return values == null ? List.of() : List.copyOf(values);
  }
}
