package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.internal.AssetStore.KeyReferences;
import com.chalkandtalk.asset.internal.storage.ObjectStorage;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Removes stored objects that only {@code DELETED} rows reference: the leftovers of a post-commit
 * delete in {@link AssetService#delete} that failed (for example, storage was unreachable).
 *
 * <p>It walks the stored keys, so it finds every such object regardless of when the delete failed.
 * A key is removed only if at least one row references it and none of them is live; keys with no
 * row at all are left alone, because an upload in progress stores its object before inserting its
 * row. Each removal re-checks the references while holding the same advisory lock as {@code delete}
 * (and, later, Copy board), so no new reference can appear meanwhile. Running it again, or on
 * several instances at once, is harmless: deleting a missing object is not an error.
 */
@Component
class OrphanObjectSweeper {

  private static final Logger log = LoggerFactory.getLogger(OrphanObjectSweeper.class);

  static final int PAGE_SIZE = 500;

  private final ObjectStorage storage;
  private final AssetStore store;
  private final TransactionTemplate transactions;

  OrphanObjectSweeper(ObjectStorage storage, AssetStore store, TransactionTemplate transactions) {
    this.storage = storage;
    this.store = store;
    this.transactions = transactions;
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
    int removed = 0;
    String after = null;
    List<String> page;
    do {
      page = storage.list(AssetService.KEY_PREFIX, after, PAGE_SIZE);
      Map<String, KeyReferences> references = store.references(page);
      for (String key : page) {
        KeyReferences refs = references.get(key);
        if (refs != null && refs.live() == 0 && removeIfStillOrphaned(key)) {
          removed++;
        }
      }
      after = page.isEmpty() ? after : page.getLast();
    } while (page.size() == PAGE_SIZE);
    return removed;
  }

  private boolean removeIfStillOrphaned(String key) {
    try {
      return Boolean.TRUE.equals(
          transactions.execute(status -> {
            store.lockStorageKey(key);
            KeyReferences refs = store.references(List.of(key)).get(key);
            if (refs == null || refs.live() > 0) {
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
