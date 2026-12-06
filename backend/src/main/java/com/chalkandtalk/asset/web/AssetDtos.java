package com.chalkandtalk.asset.web;

import com.chalkandtalk.asset.internal.AssetKind;
import com.chalkandtalk.asset.internal.AssetView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/** Response bodies of the asset endpoints (API contract section 5). */
final class AssetDtos {

  private AssetDtos() {}

  /** The contract's content URL for an asset: same-origin, so it sends the session cookie. */
  static String contentUrlOf(UUID id) {
    return "/api/v1/assets/" + id + "/content";
  }

  /** The {@code Asset} type. */
  record AssetResponse(
      UUID id,
      AssetKind kind,
      String mimeType,
      long byteSize,
      String originalFilename,
      @Schema(allowableValues = {"PENDING", "READY", "FAILED"}) String status,
      @Schema(nullable = true) Integer width,
      @Schema(nullable = true) Integer height,
      @Schema(nullable = true) Integer pageCount,
      String contentUrl,
      Instant createdAt) {

    static AssetResponse of(AssetView view) {
      return new AssetResponse(
          view.id(),
          view.kind(),
          view.mimeType(),
          view.byteSize(),
          view.originalFilename(),
          view.status().name(),
          view.width(),
          view.height(),
          view.pageCount(),
          contentUrlOf(view.id()),
          view.createdAt());
    }
  }
}
