import { IndexedDbRecoveryStore } from '@cat/canvas-engine/view';

let store: IndexedDbRecoveryStore | null = null;

/** The browser's local recovery buffer (persistence.md §7), one per page. */
export function recoveryStore(): IndexedDbRecoveryStore {
  store ??= new IndexedDbRecoveryStore();
  return store;
}
