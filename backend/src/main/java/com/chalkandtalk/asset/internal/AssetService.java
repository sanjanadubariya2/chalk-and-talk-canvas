package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.internal.storage.ObjectStorage;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.Ids;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

/**
 * Asset upload, lookup, content access and deletion (API contract section 5). Every operation is
 * scoped to the owner; another user's asset is reported as not found.
 *
 * <p>Uploads are processed synchronously from a temporary file: the type is sniffed from the magic
 * bytes, the per-kind size limit is enforced, metadata is extracted with bounded parsers, the bytes
 * are hashed and stored through {@link ObjectStorage}, and only then is a {@code READY} row
 * written. Nothing is buffered in memory as a whole.
 */
@Service
public class AssetService {

  private static final Logger log = LoggerFactory.getLogger(AssetService.class);

  /** Every asset object key starts with this. */
  static final String KEY_PREFIX = "assets/";

  private static final int HASH_BUFFER_BYTES = 64 * 1024;

  private final AssetStore store;
  private final ObjectStorage storage;
  private final PdfInspector pdfInspector;
  private final AssetLimits limits;
  private final AssetUploadLimits uploadLimits;
  private final Clock clock;

  AssetService(
      AssetStore store,
      ObjectStorage storage,
      PdfInspector pdfInspector,
      AssetLimits limits,
      AssetUploadLimits uploadLimits,
      Clock clock) {
    this.store = store;
    this.storage = storage;
    this.pdfInspector = pdfInspector;
    this.limits = limits;
    this.uploadLimits = uploadLimits;
    this.clock = clock;
  }

  /**
   * Extra limits on top of the per-kind limits, for uploads with a narrower purpose (board
   * thumbnails, A3-T8).
   *
   * @param types the only accepted types; anything else is {@code 415} with {@code typeMessage}
   * @param maxBytes the size limit, applied when lower than the per-kind limit
   * @param maxWidth the largest accepted image width; larger is {@code 413}
   * @param maxHeight the largest accepted image height; larger is {@code 413}
   */
  record Restriction(
      Set<DetectedType> types, String typeMessage, long maxBytes, int maxWidth, int maxHeight) {}

  /**
   * {@code POST /assets}: applies the per-user upload limits ({@code 429}), then validates and
   * stores the file and records it as a {@code READY} asset.
   */
  public AssetView upload(UUID ownerId, MultipartFile file) {
    uploadLimits.acquire(ownerId, file.getSize());
    return upload(ownerId, file, null);
  }

  /**
   * As {@link #upload(UUID, MultipartFile)}, with {@code restriction} applied when it is not {@code
   * null}.
   */
  AssetView upload(UUID ownerId, MultipartFile file, Restriction restriction) {
    Path temp = null;
    try {
      temp = Files.createTempFile("cat-asset-", ".upload");
      // A part that Tomcat spooled to disk is moved, not copied through memory.
      file.transferTo(temp);
      return store(ownerId, temp, file.getOriginalFilename(), restriction);
    } catch (IOException e) {
      throw new UncheckedIOException("Could not process the upload", e);
    } finally {
      deleteTempFile(temp);
    }
  }

  private AssetView store(UUID ownerId, Path file, String clientFilename, Restriction restriction)
      throws IOException {
    long size = Files.size(file);
    DetectedType type =
        ContentSniffer.sniff(readHead(file), size).orElseThrow(AssetService::unsupportedType);
    if (restriction != null && !restriction.types().contains(type)) {
      throw unsupported(restriction.typeMessage());
    }
    long max = limits.maxBytes(type.kind());
    if (restriction != null) {
      max = Math.min(max, restriction.maxBytes());
    }
    if (size > max) {
      throw new ApiException(
          ErrorCode.PAYLOAD_TOO_LARGE,
          "The file is larger than the " + max + "-byte limit for " + type.mimeType() + ".");
    }
    Integer width = null;
    Integer height = null;
    Integer pageCount = null;
    switch (type.kind()) {
      case IMAGE -> {
        ImageDimensions.Size dimensions =
            ImageDimensions.read(file, type)
                .orElseThrow(() -> unsupported("The image header could not be read."));
        long pixels = (long) dimensions.width() * dimensions.height();
        if (pixels > limits.maxImagePixels()) {
          // Header dimensions only: the image is never decoded, but clients will decode it.
          throw new ApiException(
              ErrorCode.PAYLOAD_TOO_LARGE,
              "The image is "
                  + dimensions.width()
                  + " x "
                  + dimensions.height()
                  + " pixels; the limit is "
                  + limits.maxImagePixels()
                  + " pixels.");
        }
        if (restriction != null
            && (dimensions.width() > restriction.maxWidth()
                || dimensions.height() > restriction.maxHeight())) {
          throw new ApiException(
              ErrorCode.PAYLOAD_TOO_LARGE,
              "The image is "
                  + dimensions.width()
                  + " x "
                  + dimensions.height()
                  + " pixels; the limit is "
                  + restriction.maxWidth()
                  + " x "
                  + restriction.maxHeight()
                  + " pixels.");
        }
        width = dimensions.width();
        height = dimensions.height();
      }
      case PDF ->
          pageCount =
              pdfInspector
                  .pageCount(file)
                  .orElseThrow(() ->
                      unsupported(
                          "The PDF could not be read. Password-protected and damaged PDFs"
                              + " are not supported."));
      case MODEL_3D -> {
        // The GLB header was checked while sniffing; the model is not parsed on the server.
      }
    }
    String sha256 = sha256(file);

    UUID id = Ids.newId(clock);
    String key = KEY_PREFIX + id;
    AssetView asset =
        new AssetView(
            id,
            ownerId,
            type.kind(),
            type.mimeType(),
            size,
            sha256,
            key,
            FilenameSanitizer.sanitize(clientFilename),
            AssetStatus.READY,
            width,
            height,
            pageCount,
            clock.instant().truncatedTo(ChronoUnit.MICROS));
    storage.put(key, file, type.mimeType());
    try {
      store.insert(asset);
    } catch (RuntimeException e) {
      deleteObjectQuietly(key);
      throw e;
    }
    return asset;
  }

  /** The caller's asset (any status but {@code DELETED}). */
  public AssetView get(UUID ownerId, UUID id) {
    return store.findOwned(id, ownerId).orElseThrow(AssetService::notFound);
  }

  /** The caller's asset if its content can be served ({@code READY}). */
  public AssetView getReadable(UUID ownerId, UUID id) {
    AssetView asset = get(ownerId, id);
    if (asset.status() != AssetStatus.READY) {
      throw notFound();
    }
    return asset;
  }

  /**
   * Opens {@code length} bytes of {@code asset}'s content from {@code offset}. The caller closes
   * the stream.
   */
  public InputStream openContent(AssetView asset, long offset, long length) {
    try {
      return storage.open(asset.storageKey(), offset, length);
    } catch (ObjectStorage.ObjectNotFoundException e) {
      log.error("Stored object missing for asset {}", asset.id());
      throw new ApiException(ErrorCode.INTERNAL_ERROR, "The asset content is unavailable.");
    } catch (IOException e) {
      throw new UncheckedIOException("Could not read the asset content", e);
    }
  }

  /**
   * Marks the caller's asset {@code DELETED}. The stored object is removed after commit if no other
   * live row references its storage key.
   */
  @Transactional
  public void delete(UUID ownerId, UUID id) {
    if (!deleteIfOwned(ownerId, id)) {
      throw notFound();
    }
  }

  /**
   * As {@link #delete}, but reports an unknown, foreign or already deleted asset by returning
   * {@code false} instead of throwing.
   */
  @Transactional
  boolean deleteIfOwned(UUID ownerId, UUID id) {
    AssetView asset = store.findOwnedForUpdate(id, ownerId).orElse(null);
    if (asset == null) {
      return false;
    }
    store.lockStorageKey(asset.storageKey());
    store.markDeleted(id);
    if (store.countLiveReferences(asset.storageKey()) == 0) {
      String key = asset.storageKey();
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              deleteObjectQuietly(key);
            }
          });
    }
    return true;
  }

  /**
   * Removes the stored object {@code key} if the current transaction rolls back, so an object whose
   * row was rolled back does not wait for the orphan sweeper.
   */
  void deleteObjectOnRollback(String key) {
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCompletion(int status) {
            if (status == STATUS_ROLLED_BACK) {
              deleteObjectQuietly(key);
            }
          }
        });
  }

  private void deleteObjectQuietly(String key) {
    try {
      storage.delete(key);
    } catch (IOException | RuntimeException e) {
      // The row no longer references it; the object is an orphan until removed manually.
      log.error("Could not delete stored object {}", key, e);
    }
  }

  private static byte[] readHead(Path file) throws IOException {
    try (InputStream in = Files.newInputStream(file)) {
      return in.readNBytes(ContentSniffer.HEAD_BYTES);
    }
  }

  private static String sha256(Path file) throws IOException {
    MessageDigest digest;
    try {
      digest = MessageDigest.getInstance("SHA-256");
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
    byte[] buffer = new byte[HASH_BUFFER_BYTES];
    try (InputStream in = Files.newInputStream(file)) {
      int n;
      while ((n = in.read(buffer)) > 0) {
        digest.update(buffer, 0, n);
      }
    }
    return HexFormat.of().formatHex(digest.digest());
  }

  private static void deleteTempFile(Path temp) {
    if (temp == null) {
      return;
    }
    try {
      Files.deleteIfExists(temp);
    } catch (IOException e) {
      log.warn("Could not delete temporary upload file {}", temp, e);
    }
  }

  private static ApiException unsupportedType() {
    return unsupported(
        "The file type is not supported. Allowed: PNG, JPEG, WebP, GIF, PDF and binary glTF (GLB).");
  }

  private static ApiException unsupported(String detail) {
    return new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE, detail);
  }

  private static ApiException notFound() {
    return ApiException.notFound("Asset not found.");
  }
}
