package com.chalkandtalk.asset.internal;

import jakarta.validation.constraints.NotNull;
import java.nio.file.Path;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Asset configuration ({@code chalkandtalk.assets.*}). Credentials are never configured here; they
 * come from environment variables (see {@code infrastructure/.env.example}).
 *
 * @param storage which storage adapter to use and its settings (ADR-007)
 * @param pdfParseTimeout how long PDF inspection may take before the upload is rejected
 */
@ConfigurationProperties(prefix = "chalkandtalk.assets")
@Validated
public record AssetProperties(
    @NotNull Storage storage, @DefaultValue("15s") @NotNull Duration pdfParseTimeout) {

  /** {@code type} is {@code filesystem} (development, the default) or {@code s3}. */
  public record Storage(
      @DefaultValue("filesystem") @NotNull String type, Filesystem filesystem, S3 s3) {}

  /** The local directory that holds the objects. */
  public record Filesystem(Path root) {}

  /**
   * An S3-compatible service. {@code endpoint} is empty for AWS S3 and set for Silo (for example
   * {@code http://localhost:9000}, with {@code pathStyleAccess=true}). If the access key ID and
   * secret are empty, the AWS default credentials chain is used.
   */
  public record S3(
      String endpoint,
      @DefaultValue("us-east-1") String region,
      String bucket,
      @DefaultValue("false") boolean pathStyleAccess,
      String accessKeyId,
      String secretAccessKey,
      @DefaultValue("false") boolean createBucketIfMissing) {}
}
