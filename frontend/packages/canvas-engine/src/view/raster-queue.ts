/**
 * Work spread over frames by a per-frame budget (performance.md §6, text re-rasterisation).
 * Items are processed in queue order; each `drain` processes items until their reported cost
 * reaches the budget, and always at least one, so the queue cannot stall on a costly item.
 */
export class RasterQueue<T> {
  private items: readonly T[] = [];
  private next = 0;

  constructor(private readonly budget: number) {}

  /** Replaces the queue: `first` before `later`, each in the given order. */
  reset(first: readonly T[], later: readonly T[] = []): void {
    this.items = later.length === 0 ? first : [...first, ...later];
    this.next = 0;
  }

  /** Items still waiting. */
  get pending(): number {
    return this.items.length - this.next;
  }

  /**
   * Processes items while the cost spent this call is under the budget. `process` returns the
   * item's cost (0 when it had nothing to do). Returns the number of items processed.
   */
  drain(process: (item: T) => number): number {
    let spent = 0;
    let done = 0;
    while (this.next < this.items.length && spent < this.budget) {
      spent += process(this.items[this.next++] as T);
      done++;
    }
    if (this.next >= this.items.length) this.reset([]);
    return done;
  }
}
