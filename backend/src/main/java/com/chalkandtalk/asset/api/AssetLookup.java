package com.chalkandtalk.asset.api;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * Read access to a user's assets for other modules, for example lesson resources (API contract
 * section 7). Ownership is enforced: assets of other users, unknown IDs and deleted assets are
 * never returned.
 */
public interface AssetLookup {

  /**
   * @return the owner's live assets among {@code ids}, keyed by ID; missing keys mean "not found"
   */
  Map<UUID, AssetResponse> findOwned(UUID ownerId, Collection<UUID> ids);
}
