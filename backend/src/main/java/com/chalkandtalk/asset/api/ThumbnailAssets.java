package com.chalkandtalk.asset.api;

import java.util.UUID;
import org.springframework.web.multipart.MultipartFile;

/**
 * Stores and discards board thumbnails (A3-T8, API contract section 4 "Thumbnails"). A thumbnail is
 * an ordinary {@code IMAGE} asset owned by the board owner, with tighter limits than a normal
 * upload.
 */
public interface ThumbnailAssets {

  /** Largest accepted thumbnail file. */
  long MAX_BYTES = 256 * 1024;

  /** Largest accepted width and height, in pixels. */
  int MAX_DIMENSION = 640;

  /**
   * Validates {@code file} (PNG or WebP by magic bytes, at most {@link #MAX_BYTES} and {@link
   * #MAX_DIMENSION} pixels on each side) and stores it as a {@code READY} image asset owned by
   * {@code ownerId}.
   *
   * <p>Must run inside the caller's transaction: if that transaction rolls back, the stored object
   * is removed after the rollback.
   *
   * @return the new asset's ID
   * @throws com.chalkandtalk.shared.api.ApiException {@code 415} for another type or an unreadable
   *     header, {@code 413} when the file or its dimensions are too large
   */
  UUID store(UUID ownerId, MultipartFile file);

  /**
   * Marks the owner's asset {@code DELETED}; the stored object is removed after commit when no live
   * row references it, otherwise by the sweeper. Unknown, foreign and already deleted IDs are
   * ignored.
   */
  void discard(UUID ownerId, UUID assetId);
}
