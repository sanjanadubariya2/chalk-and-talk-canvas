package com.chalkandtalk.asset.internal.storage;

import com.chalkandtalk.asset.internal.AssetProperties;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Exception;

/** Selects the {@link ObjectStorage} adapter from {@code chalkandtalk.assets.storage.type}. */
@Configuration(proxyBeanMethods = false)
public class StorageConfiguration {

  private static final Logger log = LoggerFactory.getLogger(StorageConfiguration.class);

  static final String TYPE = "chalkandtalk.assets.storage.type";

  @Bean
  @ConditionalOnProperty(name = TYPE, havingValue = "filesystem", matchIfMissing = true)
  ObjectStorage filesystemObjectStorage(AssetProperties properties) throws IOException {
    AssetProperties.Filesystem filesystem = properties.storage().filesystem();
    if (filesystem == null || filesystem.root() == null || filesystem.root().toString().isBlank()) {
      throw new IllegalStateException(
          "chalkandtalk.assets.storage.filesystem.root (STORAGE_FILESYSTEM_ROOT) is required");
    }
    Path root = filesystem.root();
    log.info("Asset storage: local filesystem at {}", root.toAbsolutePath());
    return new FilesystemObjectStorage(root);
  }

  @Bean(destroyMethod = "close")
  @ConditionalOnProperty(name = TYPE, havingValue = "s3")
  S3Client s3Client(AssetProperties properties) {
    return s3Client(requireS3(properties));
  }

  @Bean
  @ConditionalOnProperty(name = TYPE, havingValue = "s3")
  ObjectStorage s3ObjectStorage(S3Client client, AssetProperties properties) {
    AssetProperties.S3 s3 = requireS3(properties);
    if (s3.createBucketIfMissing()) {
      createBucketIfMissing(client, s3.bucket());
    }
    log.info("Asset storage: S3-compatible bucket {}", s3.bucket());
    return new S3ObjectStorage(client, s3.bucket());
  }

  /** Builds a synchronous S3 client for {@code s3}. */
  public static S3Client s3Client(AssetProperties.S3 s3) {
    S3ClientBuilder builder =
        S3Client.builder()
            .region(Region.of(s3.region()))
            .forcePathStyle(s3.pathStyleAccess())
            .credentialsProvider(credentials(s3));
    if (hasText(s3.endpoint())) {
      builder.endpointOverride(URI.create(s3.endpoint()));
    }
    return builder.build();
  }

  /** Creates {@code bucket} if it does not exist (local Silo convenience; off by default). */
  public static void createBucketIfMissing(S3Client client, String bucket) {
    try {
      client.headBucket(HeadBucketRequest.builder().bucket(bucket).build());
    } catch (NoSuchBucketException e) {
      client.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
    } catch (S3Exception e) {
      if (e.statusCode() != 404) {
        throw e;
      }
      client.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
    }
  }

  private static AwsCredentialsProvider credentials(AssetProperties.S3 s3) {
    if (hasText(s3.accessKeyId()) && hasText(s3.secretAccessKey())) {
      return StaticCredentialsProvider.create(
          AwsBasicCredentials.create(s3.accessKeyId(), s3.secretAccessKey()));
    }
    return DefaultCredentialsProvider.builder().build();
  }

  private static AssetProperties.S3 requireS3(AssetProperties properties) {
    AssetProperties.S3 s3 = properties.storage().s3();
    if (s3 == null || !hasText(s3.bucket())) {
      throw new IllegalStateException(
          "chalkandtalk.assets.storage.s3.bucket (STORAGE_S3_BUCKET) is required for S3 storage");
    }
    return s3;
  }

  private static boolean hasText(String value) {
    return value != null && !value.isBlank();
  }
}
