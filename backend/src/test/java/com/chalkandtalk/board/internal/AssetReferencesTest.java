package com.chalkandtalk.board.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.board.CanvasFixtures;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.node.ObjectNode;

class AssetReferencesTest {

  private static final UUID IMAGE_ASSET = UUID.fromString("0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e20");
  private static final UUID PDF_ASSET = UUID.fromString("0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e21");

  @Test
  void collectsImageAndAssetBearingCustomReferences() {
    assertThat(AssetReferences.collect(CanvasFixtures.everyElementType()))
        .containsExactlyInAnyOrder(IMAGE_ASSET, PDF_ASSET);
  }

  @Test
  void readsModel3dButIgnoresOtherCustomTypesAndMalformedValues() {
    ObjectNode doc = CanvasFixtures.everyElementType();
    ObjectNode custom = CanvasFixtures.element(doc, "custom");

    custom.put("customType", "teaching-tools/model-3d");
    assertThat(AssetReferences.collect(doc)).contains(PDF_ASSET);

    custom.put("customType", "teaching-tools/function-graph");
    assertThat(AssetReferences.collect(doc)).containsExactly(IMAGE_ASSET);

    custom.put("customType", "curriculum/pdf-page");
    ((ObjectNode) custom.get("data")).put("assetId", "not-a-uuid");
    assertThat(AssetReferences.collect(doc)).containsExactly(IMAGE_ASSET);
    ((ObjectNode) custom.get("data")).put("assetId", 42);
    assertThat(AssetReferences.collect(doc)).containsExactly(IMAGE_ASSET);
    custom.put("data", "opaque");
    assertThat(AssetReferences.collect(doc)).containsExactly(IMAGE_ASSET);
  }

  @Test
  void deduplicatesRepeatedReferences() {
    ObjectNode doc = CanvasFixtures.everyElementType();
    ((ObjectNode) CanvasFixtures.element(doc, "custom").get("data"))
        .put("assetId", IMAGE_ASSET.toString());
    assertThat(AssetReferences.collect(doc)).containsExactly(IMAGE_ASSET);
  }

  @Test
  void rewritesOnlyMappedReferences() {
    ObjectNode doc = CanvasFixtures.everyElementType();
    UUID replacement = UUID.randomUUID();

    AssetReferences.rewrite(doc, Map.of(IMAGE_ASSET, replacement));

    assertThat(CanvasFixtures.element(doc, "image").get("assetId").asString())
        .isEqualTo(replacement.toString());
    assertThat(CanvasFixtures.element(doc, "custom").get("data").get("assetId").asString())
        .isEqualTo(PDF_ASSET.toString());
    assertThat(CanvasFixtures.element(doc, "custom").get("data").get("pageNumber").asInt())
        .isEqualTo(3);
  }

  @Test
  void copyTitleIsPrefixedAndTrimmedTo200() {
    assertThat(BoardService.copyTitle("Fractions")).isEqualTo("Copy of Fractions");
    assertThat(BoardService.copyTitle("x".repeat(200))).hasSize(200).startsWith("Copy of x");
    String emoji = "😀";
    // "Copy of " (8) + "a" puts a high surrogate at index 199.
    String title = BoardService.copyTitle("a" + emoji.repeat(100));
    assertThat(title).hasSize(199);
    assertThat(Character.isHighSurrogate(title.charAt(title.length() - 1))).isFalse();
  }
}
