package com.chalkandtalk.asset.internal.storage;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.asset.SiloContainer;
import java.io.IOException;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;

/** The S3 adapter against a real S3-compatible server: PGSTY Silo in Testcontainers. */
@Testcontainers
class S3ObjectStorageTest extends ObjectStorageContractTest {

  private static final String BUCKET = "assets-test";

  @Container static final SiloContainer SILO = new SiloContainer();

  private static S3Client client;
  private static S3ObjectStorage storage;

  @BeforeAll
  static void connect() {
    client = StorageConfiguration.s3Client(SILO.s3Properties(BUCKET, true));
    StorageConfiguration.createBucketIfMissing(client, BUCKET);
    storage = new S3ObjectStorage(client, BUCKET);
  }

  @AfterAll
  static void close() {
    client.close();
  }

  @Override
  ObjectStorage storage() {
    return storage;
  }

  @Test
  void storesTheContentType() throws IOException {
    String key = newKey();
    storage.put(key, file(randomBytes(32)), "model/gltf-binary");

    HeadObjectResponse head =
        client.headObject(HeadObjectRequest.builder().bucket(BUCKET).key(key).build());
    assertThat(head.contentType()).isEqualTo("model/gltf-binary");
    assertThat(head.contentLength()).isEqualTo(32);
  }

  @Test
  void creatingAnExistingBucketIsANoOp() throws IOException {
    StorageConfiguration.createBucketIfMissing(client, BUCKET);
    assertThat(storage.exists(newKey())).isFalse();
  }
}
