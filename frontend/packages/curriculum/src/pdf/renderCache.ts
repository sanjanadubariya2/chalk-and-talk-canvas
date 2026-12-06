/**
 * A least-recently-used cache bounded by a byte budget, for rendered page bitmaps.
 *
 * Invariant: `bytesUsed <= budgetBytes` after every operation. An item larger
 * than the whole budget is never stored. `onEvict` runs for every value that
 * leaves the cache (eviction, replacement, delete or clear), so callers can
 * release GPU or bitmap memory, e.g. `bitmap.close()`.
 */

export interface RenderCacheOptions<V> {
  budgetBytes: number;
  onEvict?: (key: string, value: V) => void;
}

interface Slot<V> {
  value: V;
  bytes: number;
}

export class RenderCache<V> {
  readonly budgetBytes: number;
  private readonly onEvict: ((key: string, value: V) => void) | undefined;
  // Map iteration order is insertion order: first = least recently used.
  private readonly slots = new Map<string, Slot<V>>();
  private used = 0;

  constructor(options: RenderCacheOptions<V>) {
    if (!(Number.isFinite(options.budgetBytes) && options.budgetBytes > 0)) {
      throw new RangeError('budgetBytes must be a positive number');
    }
    this.budgetBytes = options.budgetBytes;
    this.onEvict = options.onEvict;
  }

  get bytesUsed(): number {
    return this.used;
  }

  get size(): number {
    return this.slots.size;
  }

  has(key: string): boolean {
    return this.slots.has(key);
  }

  /** Returns the value and marks it as most recently used. */
  get(key: string): V | undefined {
    const slot = this.slots.get(key);
    if (!slot) return undefined;
    this.slots.delete(key);
    this.slots.set(key, slot);
    return slot.value;
  }

  /**
   * Stores a value. Returns false (and releases the value via `onEvict`) when it
   * is larger than the whole budget.
   */
  set(key: string, value: V, bytes: number): boolean {
    if (!(Number.isFinite(bytes) && bytes >= 0))
      throw new RangeError('bytes must be a non-negative number');
    this.delete(key);
    if (bytes > this.budgetBytes) {
      this.onEvict?.(key, value);
      return false;
    }
    while (this.used + bytes > this.budgetBytes) {
      const oldest = this.slots.keys().next();
      if (oldest.done) break;
      this.delete(oldest.value);
    }
    this.slots.set(key, { value, bytes });
    this.used += bytes;
    return true;
  }

  delete(key: string): boolean {
    const slot = this.slots.get(key);
    if (!slot) return false;
    this.slots.delete(key);
    this.used -= slot.bytes;
    this.onEvict?.(key, slot.value);
    return true;
  }

  /** Removes every entry whose key starts with `prefix`, e.g. all renders of one document. */
  deleteByPrefix(prefix: string): number {
    let n = 0;
    for (const key of [...this.slots.keys()]) if (key.startsWith(prefix) && this.delete(key)) n++;
    return n;
  }

  clear(): void {
    for (const key of [...this.slots.keys()]) this.delete(key);
  }

  /** Keys from least to most recently used. Intended for tests and diagnostics. */
  keys(): string[] {
    return [...this.slots.keys()];
  }
}

/**
 * Quantises the scale to a few discrete steps, so small zoom changes reuse a
 * render. It rounds up to the next quarter step, so text never renders below
 * the requested resolution.
 */
export function quantiseRenderScale(scale: number): number {
  if (!(scale > 0)) throw new RangeError('scale must be > 0');
  return Math.ceil(scale * 4) / 4;
}

export function renderCacheKey(documentId: string, pageNumber: number, scale: number): string {
  return `${documentId}#${pageNumber}@${quantiseRenderScale(scale)}`;
}

/** Bytes for an RGBA bitmap. */
export function bitmapBytes(width: number, height: number): number {
  return Math.ceil(width) * Math.ceil(height) * 4;
}
