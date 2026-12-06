import type { Patch } from '../store/patches';

/**
 * Undo/redo over inverse patches.
 *
 * Each entry stores the forward patches (for redo) and the inverse patches (for undo).
 * Coalescing: consecutive entries with the same `coalesceKey`, committed within
 * `coalesceWindowMs` of each other, merge into one step. Examples are arrow-key nudges,
 * colour slider drags and text typing bursts. A transaction is always one entry.
 *
 * History is per editor session (in memory). It is not persisted, matching schema §1.6
 * (no session state in the document).
 */
export interface HistoryEntry {
  label: string;
  forward: Patch[];
  inverse: Patch[];
  coalesceKey: string | undefined;
  time: number;
}

export interface HistoryOptions {
  limit?: number;
  coalesceWindowMs?: number;
  now?: () => number;
}

export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private readonly limit: number;
  private readonly window: number;
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();
  /** Set by `seal()` so the next push never merges into the current top entry. */
  private sealed = false;

  constructor(options: HistoryOptions = {}) {
    this.limit = options.limit ?? 200;
    this.window = options.coalesceWindowMs ?? 1000;
    this.now = options.now ?? (() => Date.now());
  }

  push(entry: Omit<HistoryEntry, 'time'>): void {
    if (entry.forward.length === 0 && entry.inverse.length === 0) return;
    const time = this.now();
    const top = this.undoStack[this.undoStack.length - 1];
    this.redoStack = [];
    if (
      !this.sealed &&
      top &&
      entry.coalesceKey !== undefined &&
      top.coalesceKey === entry.coalesceKey &&
      time - top.time <= this.window
    ) {
      // forward: old then new; inverse: undo new first, then old.
      top.forward = [...top.forward, ...entry.forward];
      top.inverse = [...entry.inverse, ...top.inverse];
      top.time = time;
    } else {
      this.undoStack.push({ ...entry, time });
      if (this.undoStack.length > this.limit) this.undoStack.shift();
    }
    this.sealed = false;
    this.emit();
  }

  /** End the current coalescing run (e.g. on pointer-up or tool change). */
  seal(): void {
    this.sealed = true;
  }

  /** Pops the next undo entry. The caller applies `entry.inverse`. */
  takeUndo(): HistoryEntry | null {
    const e = this.undoStack.pop();
    if (!e) return null;
    this.redoStack.push(e);
    this.sealed = true;
    this.emit();
    return e;
  }

  /** Pops the next redo entry. The caller applies `entry.forward`. */
  takeRedo(): HistoryEntry | null {
    const e = this.redoStack.pop();
    if (!e) return null;
    this.undoStack.push(e);
    this.sealed = true;
    this.emit();
    return e;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undoLabel(): string | null {
    return this.undoStack[this.undoStack.length - 1]?.label ?? null;
  }

  redoLabel(): string | null {
    return this.redoStack[this.redoStack.length - 1]?.label ?? null;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of [...this.listeners]) l();
  }
}
