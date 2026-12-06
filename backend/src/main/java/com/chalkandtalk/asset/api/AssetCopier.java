package com.chalkandtalk.asset.api;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * Gives another owner their own asset rows for existing stored objects, without copying bytes
 * (Duplicate board, A3-T6; Copy board, sharing section 6).
 */
public interface AssetCopier {

  /**
   * For each of {@code assetIds} that {@code sourceOwnerId} owns and that is not deleted, inserts a
   * new asset row owned by {@code targetOwnerId} pointing at the same stored object. IDs the source
   * owner does not own, unknown IDs and deleted assets are skipped, so a document cannot be used to
   * obtain someone else's asset.
   *
   * <p>Must run inside the caller's transaction: it locks the source rows and takes the same
   * storage-key lock as asset deletion, so the stored object cannot be removed while the new rows
   * are being added. The locks are released when the caller's transaction ends.
   *
   * @return the new asset ID for each copied source asset ID
   */
  Map<UUID, UUID> copyForOwner(UUID sourceOwnerId, Collection<UUID> assetIds, UUID targetOwnerId);
}
