package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.api.AssetCopier;
import com.chalkandtalk.shared.api.Ids;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@link AssetCopier}: new rows, same storage keys. Lock order matches {@link AssetService#delete}
 * (row lock, then storage-key lock) so the two cannot deadlock: source rows are share-locked in ID
 * order first, then the keys are locked in key order.
 */
@Service
class AssetCopyService implements AssetCopier {

  private final AssetStore store;
  private final Clock clock;

  AssetCopyService(AssetStore store, Clock clock) {
    this.store = store;
    this.clock = clock;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Map<UUID, UUID> copyForOwner(
      UUID sourceOwnerId, Collection<UUID> assetIds, UUID targetOwnerId) {
    List<AssetView> sources = store.findOwnedForShare(Set.copyOf(assetIds), sourceOwnerId);
    Set<String> keys = new TreeSet<>();
    sources.forEach(source -> keys.add(source.storageKey()));
    keys.forEach(store::lockStorageKey);

    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    Map<UUID, UUID> copies = new LinkedHashMap<>();
    sources.stream()
        .sorted(Comparator.comparing(AssetView::id))
        .forEach(source -> {
          UUID id = Ids.newId(clock);
          store.insert(
              new AssetView(
                  id,
                  targetOwnerId,
                  source.kind(),
                  source.mimeType(),
                  source.byteSize(),
                  source.sha256(),
                  source.storageKey(),
                  source.originalFilename(),
                  source.status(),
                  source.width(),
                  source.height(),
                  source.pageCount(),
                  now));
          copies.put(source.id(), id);
        });
    return copies;
  }
}
