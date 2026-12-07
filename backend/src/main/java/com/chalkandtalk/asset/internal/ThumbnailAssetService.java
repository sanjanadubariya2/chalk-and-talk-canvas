package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.api.ThumbnailAssets;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** {@link ThumbnailAssets}: a normal image upload with the thumbnail type and size limits. */
@Service
class ThumbnailAssetService implements ThumbnailAssets {

  static final AssetService.Restriction THUMBNAIL =
      new AssetService.Restriction(
          Set.of(DetectedType.PNG, DetectedType.WEBP),
          "The thumbnail must be a PNG or WebP image.",
          MAX_BYTES,
          MAX_DIMENSION,
          MAX_DIMENSION);

  private final AssetService assets;

  ThumbnailAssetService(AssetService assets) {
    this.assets = assets;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public UUID store(UUID ownerId, MultipartFile file) {
    AssetView asset = assets.upload(ownerId, file, THUMBNAIL);
    assets.deleteObjectOnRollback(asset.storageKey());
    return asset.id();
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void discard(UUID ownerId, UUID assetId) {
    assets.deleteIfOwned(ownerId, assetId);
  }
}
