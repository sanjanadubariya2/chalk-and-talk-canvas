package com.chalkandtalk.shared.internal;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.SpecVersion;
import io.swagger.v3.oas.models.media.Schema;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springdoc.core.customizers.OpenApiCustomizer;

/**
 * Rewrites a nullable reference so generators see it as nullable (A3-T7 review).
 *
 * <p>For a property such as {@code @Schema(nullable = true) AiUsage usage}, springdoc writes {@code
 * {"$ref": "...AiUsage", "type": "null"}} in OpenAPI 3.1. A {@code $ref} with a sibling {@code
 * type} is ambiguous, and openapi-typescript generates a non-nullable type from it. This customizer
 * replaces each such property with {@code {"oneOf": [{"$ref": ...}, {"type": "null"}]}}, keeping
 * its description. It changes only the documentation, never the wire format.
 */
// The swagger-models API exposes raw Schema types (Components.getSchemas).
@SuppressWarnings("rawtypes")
final class NullableReferences implements OpenApiCustomizer {

  @Override
  public void customise(OpenAPI openApi) {
    if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
      return;
    }
    openApi.getComponents().getSchemas().values().forEach(NullableReferences::rewrite);
  }

  private static void rewrite(Schema<?> schema) {
    if (schema == null) {
      return;
    }
    Map<String, Schema> properties = schema.getProperties();
    if (properties != null) {
      for (Map.Entry<String, Schema> property : properties.entrySet()) {
        Schema<?> value = property.getValue();
        if (isNullableReference(value)) {
          property.setValue(oneOfNull(value));
        } else {
          rewrite(value);
        }
      }
    }
    if (schema.getItems() != null) {
      if (isNullableReference(schema.getItems())) {
        schema.setItems(oneOfNull(schema.getItems()));
      } else {
        rewrite(schema.getItems());
      }
    }
  }

  static boolean isNullableReference(Schema<?> schema) {
    if (schema == null || schema.get$ref() == null) {
      return false;
    }
    Set<String> types = schema.getTypes();
    return Boolean.TRUE.equals(schema.getNullable())
        || "null".equals(schema.getType())
        || (types != null && types.contains("null"));
  }

  private static Schema<Object> oneOfNull(Schema<?> nullableReference) {
    Schema<Object> reference = new Schema<>();
    reference.setSpecVersion(SpecVersion.V31);
    reference.set$ref(nullableReference.get$ref());
    Schema<Object> nullType = new Schema<>();
    nullType.setSpecVersion(SpecVersion.V31);
    nullType.setTypes(Set.of("null"));
    List<Schema> alternatives = new ArrayList<>(List.of(reference, nullType));
    Schema<Object> result = new Schema<>();
    result.setSpecVersion(SpecVersion.V31);
    result.setOneOf(alternatives);
    result.setDescription(nullableReference.getDescription());
    return result;
  }
}
