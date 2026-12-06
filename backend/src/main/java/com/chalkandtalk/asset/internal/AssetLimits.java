package com.chalkandtalk.asset.internal;

import jakarta.validation.constraints.Positive;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Upload limits (database design 3.3: 20 MB for images, 50 MB for PDFs and 3D models; API contract
 * section 5: at most 50 megapixels per image). Images and PDFs share {@code chalkandtalk.limits.*}
 * with the capabilities endpoint.
 */
@ConfigurationProperties(prefix = "chalkandtalk.limits")
@Validated
public record AssetLimits(
    @DefaultValue("20971520") @Positive long maxImageBytes,
    @DefaultValue("52428800") @Positive long maxPdfBytes,
    @DefaultValue("52428800") @Positive long maxModelBytes,
    @DefaultValue("50000000") @Positive long maxImagePixels) {

  /** The limit for {@code kind}. */
  long maxBytes(AssetKind kind) {
    return switch (kind) {
      case IMAGE -> maxImageBytes;
      case PDF -> maxPdfBytes;
      case MODEL_3D -> maxModelBytes;
    };
  }
}
