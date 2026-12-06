package com.chalkandtalk.asset.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * The contract's {@code Asset} type (API contract section 5). Public so that other modules
 * embedding an asset (curriculum's {@code LessonResource.asset}) produce exactly the same JSON.
 */
public record AssetResponse(
    UUID id,
    @Schema(allowableValues = {"IMAGE", "PDF", "MODEL_3D"}) String kind,
    String mimeType,
    long byteSize,
    String originalFilename,
    @Schema(allowableValues = {"PENDING", "READY", "FAILED"}) String status,
    @Schema(nullable = true) Integer width,
    @Schema(nullable = true) Integer height,
    @Schema(nullable = true) Integer pageCount,
    String contentUrl,
    Instant createdAt) {

  /** The contract's content URL for an asset: same-origin, so it sends the session cookie. */
  public static String contentUrlOf(UUID id) {
    return "/api/v1/assets/" + id + "/content";
  }
}
