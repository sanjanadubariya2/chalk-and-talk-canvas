package com.chalkandtalk.board.internal;

import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * The asset references of a canvas document, from the known fields only (sharing section 5): {@code
 * image.assetId}, and {@code custom.data.assetId} for the asset-bearing custom types registered in
 * canvas-document-schema section 4.7. Any other {@code custom.data} is opaque and is never read.
 */
final class AssetReferences {

  /** Custom element types whose {@code data.assetId} references an asset (sharing section 5). */
  static final Set<String> ASSET_BEARING_CUSTOM_TYPES =
      Set.of("curriculum/pdf-page", "teaching-tools/model-3d");

  private AssetReferences() {}

  /** Every asset ID the document references, in document order, without duplicates. */
  static Set<UUID> collect(JsonNode document) {
    Set<UUID> ids = new LinkedHashSet<>();
    forEachReference(document, (holder, id) -> ids.add(id));
    return ids;
  }

  /** Replaces each referenced ID that {@code replacements} maps; other references stay. */
  static void rewrite(JsonNode document, Map<UUID, UUID> replacements) {
    forEachReference(
        document,
        (holder, id) -> {
          UUID replacement = replacements.get(id);
          if (replacement != null) {
            holder.put("assetId", replacement.toString());
          }
        });
  }

  private interface ReferenceVisitor {
    void visit(ObjectNode holder, UUID assetId);
  }

  private static void forEachReference(JsonNode document, ReferenceVisitor visitor) {
    JsonNode elements = document.path("elements");
    if (!elements.isObject()) {
      return;
    }
    for (JsonNode element : elements.values()) {
      referenceHolder(element)
          .ifPresent(holder ->
              parseUuid(holder.path("assetId")).ifPresent(id -> visitor.visit(holder, id)));
    }
  }

  private static Optional<ObjectNode> referenceHolder(JsonNode element) {
    String type = element.path("type").asString("");
    if (type.equals("image") && element instanceof ObjectNode image) {
      return Optional.of(image);
    }
    if (type.equals("custom")
        && ASSET_BEARING_CUSTOM_TYPES.contains(element.path("customType").asString(""))
        && element.path("data") instanceof ObjectNode data) {
      return Optional.of(data);
    }
    return Optional.empty();
  }

  private static Optional<UUID> parseUuid(JsonNode value) {
    if (!value.isString()) {
      return Optional.empty();
    }
    try {
      return Optional.of(UUID.fromString(value.asString()));
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
  }
}
