package com.chalkandtalk.asset;

import com.chalkandtalk.asset.internal.AssetProperties;
import java.time.Duration;
import java.util.UUID;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;

/**
 * PGSTY Silo (S3-compatible; ADR-007) for integration tests, pinned to the image that {@code
 * infrastructure/docker-compose.yml} uses. The root user and password are random per container.
 */
public final class SiloContainer extends GenericContainer<SiloContainer> {

  /** Keep in step with infrastructure/docker-compose.yml. */
  public static final String IMAGE = "docker.io/pgsty/silo:RELEASE.2026-11-12T00-00-00Z";

  private static final int API_PORT = 9000;

  private final String accessKey = "test-" + UUID.randomUUID().toString().substring(0, 8);
  private final String secretKey = UUID.randomUUID().toString();

  public SiloContainer() {
    super(IMAGE);
    withCommand("server", "/data");
    withEnv("MINIO_ROOT_USER", accessKey);
    withEnv("MINIO_ROOT_PASSWORD", secretKey);
    withExposedPorts(API_PORT);
    waitingFor(
        Wait.forHttp("/minio/health/live")
            .forPort(API_PORT)
            .withStartupTimeout(Duration.ofMinutes(2)));
  }

  public String endpoint() {
    return "http://" + getHost() + ":" + getMappedPort(API_PORT);
  }

  public String accessKey() {
    return accessKey;
  }

  public String secretKey() {
    return secretKey;
  }

  /** Settings for this container's S3 API, path-style. */
  public AssetProperties.S3 s3Properties(String bucket, boolean createBucket) {
    return new AssetProperties.S3(
        endpoint(), "us-east-1", bucket, true, accessKey, secretKey, createBucket);
  }
}
