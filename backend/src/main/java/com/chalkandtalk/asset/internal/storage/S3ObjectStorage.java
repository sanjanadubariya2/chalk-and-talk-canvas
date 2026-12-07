package com.chalkandtalk.asset.internal.storage;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.List;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

/**
 * {@link ObjectStorage} on any S3-compatible service (ADR-007): S3 in production, PGSTY Silo for
 * local parity. Uploads stream from the spooled file (re-readable for SDK retries); reads use HTTP
 * range requests, so a {@code Range} download never fetches the whole object.
 */
public final class S3ObjectStorage implements ObjectStorage {

  private final S3Client client;
  private final String bucket;

  public S3ObjectStorage(S3Client client, String bucket) {
    this.client = client;
    this.bucket = bucket;
  }

  @Override
  public void put(String key, Path source, String contentType) throws IOException {
    PutObjectRequest request =
        PutObjectRequest.builder()
            .bucket(bucket)
            .key(ObjectStorage.checkKey(key))
            .contentType(contentType)
            .build();
    try {
      client.putObject(request, RequestBody.fromFile(source));
    } catch (SdkException e) {
      throw new IOException("Storing " + key + " failed", e);
    }
  }

  @Override
  public InputStream open(String key, long offset, long length) throws IOException {
    if (length <= 0) {
      return InputStream.nullInputStream();
    }
    GetObjectRequest request =
        GetObjectRequest.builder()
            .bucket(bucket)
            .key(ObjectStorage.checkKey(key))
            .range("bytes=" + offset + "-" + (offset + length - 1))
            .build();
    try {
      return client.getObject(request);
    } catch (NoSuchKeyException e) {
      throw new ObjectNotFoundException(key);
    } catch (SdkException e) {
      throw new IOException("Reading " + key + " failed", e);
    }
  }

  @Override
  public List<StoredObject> list(String prefix, String startAfter, int limit) throws IOException {
    ListObjectsV2Request.Builder request =
        ListObjectsV2Request.builder().bucket(bucket).prefix(prefix).maxKeys(limit);
    if (startAfter != null) {
      request.startAfter(startAfter);
    }
    try {
      return client.listObjectsV2(request.build()).contents().stream()
          .map(object -> new StoredObject(object.key(), object.lastModified()))
          .toList();
    } catch (SdkException e) {
      throw new IOException("Listing " + prefix + " failed", e);
    }
  }

  @Override
  public boolean exists(String key) throws IOException {
    try {
      client.headObject(
          HeadObjectRequest.builder().bucket(bucket).key(ObjectStorage.checkKey(key)).build());
      return true;
    } catch (NoSuchKeyException e) {
      return false;
    } catch (S3Exception e) {
      if (e.statusCode() == 404) {
        return false;
      }
      throw new IOException("Checking " + key + " failed", e);
    } catch (SdkException e) {
      throw new IOException("Checking " + key + " failed", e);
    }
  }

  @Override
  public void delete(String key) throws IOException {
    try {
      client.deleteObject(
          DeleteObjectRequest.builder().bucket(bucket).key(ObjectStorage.checkKey(key)).build());
    } catch (SdkException e) {
      throw new IOException("Deleting " + key + " failed", e);
    }
  }
}
