package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.api.AssetLookup;
import com.chalkandtalk.asset.api.AssetResponse;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** {@link AssetLookup} backed by {@link AssetStore}. */
@Service
class AssetLookupService implements AssetLookup {

  private final AssetStore store;

  AssetLookupService(AssetStore store) {
    this.store = store;
  }

  @Override
  @Transactional(readOnly = true)
  public Map<UUID, AssetResponse> findOwned(UUID ownerId, Collection<UUID> ids) {
    Map<UUID, AssetResponse> found = new LinkedHashMap<>();
    for (AssetView view : store.findAllOwned(ids, ownerId)) {
      found.put(view.id(), AssetResponses.of(view));
    }
    return found;
  }
}
