/**
 * Deletes every board's local recovery copy in this browser (persistence.md §7: records are per
 * browser profile, not per teacher). Sign-out (A1-T3) calls this, which matters on shared
 * classroom computers. The recovery store lives in the canvas chunk, so it is loaded on demand.
 * Rejects if the browser refuses (for example IndexedDB is unavailable).
 */
export async function clearLocalRecovery(): Promise<void> {
  const { recoveryStore } = await import('./canvas/recovery-store');
  await recoveryStore().clear();
}
