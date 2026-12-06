package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.internal.AssetStore.KeyReferences;
import com.chalkandtalk.asset.internal.storage.ObjectStorage;
import com.chalkandtalk.asset.internal.storage.ObjectStorage.StoredObject;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Removes stored objects that no live asset row references:
 *
 * <ul>
 *   <li>objects that only {@code DELETED} rows reference: the leftovers of a post-commit delete in
 *       {@link AssetService#delete} that failed (for example, storage was unreachable);
 *   <li>objects that <em>no</em> row references and that were last written more than {@link
 *       #UNREFERENCED_MIN_AGE} ago: the leftovers of an upload that stored its object and then
 *       failed before its row committed (a crash, or a lost database connection). Younger ones are
 *       left alone, because an upload in progress stores its object before inserting its row.
 * </ul>
 *
 * <p>It walks the stored keys, so it finds every such object regardless of when it was left behind.
 * Each removal re-checks the references while holding the same advisory lock as {@code delete},
 * Duplicate and Copy board, so no new reference can appear meanwhile; a copy only ever adds a
 * reference to a key that already has a live row. Running it again, or on several instances at
 * once, is harmless: deleting a missing object is not an error.
 */
@Component
class OrphanObjectSweeper {

  private static final Logger log = LoggerFactory.getLogger(OrphanObjectSweeper.class);

  static final int PAGE_SIZE = 500;

  /** How old an object that no row references must be before it is removed. */
  static final Duration UNREFERENCED_MIN_AGE = Duration.ofHours(24);

  private final ObjectStorage storage;
  private final AssetStore store;
  private final TransactionTemplate transactions;
  private final Clock clock;

  OrphanObjectSweeper(
      ObjectStorage storage, AssetStore store, TransactionTemplate transactions, Clock clock) {
    this.storage = storage;
    this.store = store;
    this.transactions = transactions;
    this.clock = clock;
  }

  @Scheduled(cron = "${chalkandtalk.assets.orphan-sweep-cron}")
  void scheduledSweep() {
    try {
      int removed = sweep();
      log.info("Orphaned asset object sweep finished: {} object(s) removed", removed);
    } catch (IOException | RuntimeException e) {
      log.error("Orphaned asset object sweep failed; it runs again on the next schedule", e);
    }
  }

  /**
   * @return how many objects were removed
   */
  int sweep() throws IOException {
    return sweep(clock.instant());
  }

  /**
   * @param now the time against which {@link #UNREFERENCED_MIN_AGE} is measured
   * @return how many objects were removed
   */
  int sweep(Instant now) throws IOException {
    Instant unreferencedCutoff = now.minus(UNREFERENCED_MIN_AGE);
    int removed = 0;
    String after = null;
    List<StoredObject> page;
    do {
      page = storage.list(AssetService.KEY_PREFIX, after, PAGE_SIZE);
      Map<String, KeyReferences> references =
          store.references(page.stream().map(StoredObject::key).toList());
      for (StoredObject object : page) {
        boolean oldEnoughIfUnreferenced = object.lastModified().isBefore(unreferencedCutoff);
        if (isOrphan(references.get(object.key()), oldEnoughIfUnreferenced)
            && removeIfStillOrphaned(object.key(), oldEnoughIfUnreferenced)) {
          removed++;
        }
      }
      after = page.isEmpty() ? after : page.getLast().key();
    } while (page.size() == PAGE_SIZE);
    return removed;
  }

  /**
   * @param refs the key's row counts; {@code null} if no row references it
   */
  private static boolean isOrphan(KeyReferences refs, boolean oldEnoughIfUnreferenced) {
    return refs == null ? oldEnoughIfUnreferenced : refs.live() == 0;
  }

  private boolean removeIfStillOrphaned(String key, boolean oldEnoughIfUnreferenced) {
    try {
      return Boolean.TRUE.equals(
          transactions.execute(status -> {
            store.lockStorageKey(key);
            KeyReferences refs = store.references(List.of(key)).get(key);
            if (!isOrphan(refs, oldEnoughIfUnreferenced)) {
              return false;
            }
            try {
              // Inside the lock: nothing can start referencing the key until this commits.
              storage.delete(key);
            } catch (IOException e) {
              throw new StorageDeleteFailed(e);
            }
            return true;
          }));
    } catch (StorageDeleteFailed e) {
      log.warn("Could not remove orphaned object {}; will retry next run", key, e.getCause());
      return false;
    }
  }

  private static final class StorageDeleteFailed extends RuntimeException {
    private static final long serialVersionUID = 1L;

    StorageDeleteFailed(IOException cause) {
      super(cause);
    }
  }
}
