import type { FrameResult } from './renderer';

/**
 * Development diagnostics (Architect follow-up to PR #12): log long animation frames while the
 * canvas runs, with what the canvas drew in them, so stalls seen in manual testing (A1-T4) can
 * be attributed without a trace. Off unless the shell opts in (`<CanvasView debugLongFrames>`),
 * which it should do only in development builds or behind a debug flag.
 */

export interface LongFrameScript {
  readonly invoker: string;
  readonly sourceURL: string;
  readonly sourceFunctionName: string;
  readonly duration: number;
}

export interface CanvasFrameNote {
  /** rAF timestamp (same time base as `performance.now()`). */
  readonly time: number;
  readonly scene: boolean;
  readonly overlay: boolean;
  readonly ink: boolean;
}

export interface LongFrameRecord {
  readonly entryType: 'long-animation-frame' | 'longtask';
  readonly startTime: number;
  readonly duration: number;
  /** `long-animation-frame` only. */
  readonly blockingDuration: number | null;
  readonly renderStart: number | null;
  readonly styleAndLayoutStart: number | null;
  /** The longest scripts in the frame (`long-animation-frame` only), longest first. */
  readonly scripts: readonly LongFrameScript[];
  /** Canvas frames that started inside this long frame. */
  readonly canvasFrames: readonly CanvasFrameNote[];
}

export interface LongFrameLoggerOptions {
  /** Report frames at least this long (ms). Default 50. */
  readonly thresholdMs?: number;
  /** Where records go. Default: `console.warn`. */
  readonly log?: (record: LongFrameRecord) => void;
  /** Records kept in `records` (oldest dropped). Default 100. */
  readonly maxRecords?: number;
  /** Injected for tests; defaults to the global `PerformanceObserver`. */
  readonly PerformanceObserver?: PerformanceObserverLike;
}

export interface PerformanceObserverLike {
  new (callback: (list: { getEntries(): PerformanceEntry[] }) => void): {
    observe(options: { type: string; buffered?: boolean }): void;
    disconnect(): void;
  };
  readonly supportedEntryTypes?: readonly string[];
}

export interface LongFrameLogger {
  /** Which entry type is observed; `null` when the browser supports neither. */
  readonly observing: 'long-animation-frame' | 'longtask' | null;
  readonly records: readonly LongFrameRecord[];
  /** Called by the view after each rendered frame. */
  noteFrame(result: FrameResult, time: number): void;
  stop(): void;
}

interface LoafEntry extends PerformanceEntry {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: readonly {
    invoker?: string;
    sourceURL?: string;
    sourceFunctionName?: string;
    duration: number;
  }[];
}

const FRAME_NOTES = 240;

export function startLongFrameLogger(options: LongFrameLoggerOptions = {}): LongFrameLogger {
  const threshold = options.thresholdMs ?? 50;
  const maxRecords = options.maxRecords ?? 100;
  const log =
    options.log ??
    ((r: LongFrameRecord) => console.warn(`[canvas] long frame ${r.duration.toFixed(1)} ms`, r));
  const Observer =
    options.PerformanceObserver ??
    (globalThis as { PerformanceObserver?: PerformanceObserverLike }).PerformanceObserver;
  const supported = Observer?.supportedEntryTypes ?? [];
  const observing = supported.includes('long-animation-frame')
    ? 'long-animation-frame'
    : supported.includes('longtask')
      ? 'longtask'
      : null;

  const records: LongFrameRecord[] = [];
  const notes: CanvasFrameNote[] = [];
  let observer: InstanceType<PerformanceObserverLike> | null = null;

  if (Observer && observing) {
    observer = new Observer((list) => {
      for (const entry of list.getEntries() as LoafEntry[]) {
        if (entry.duration < threshold) continue;
        const end = entry.startTime + entry.duration;
        const record: LongFrameRecord = {
          entryType: observing,
          startTime: entry.startTime,
          duration: entry.duration,
          blockingDuration: entry.blockingDuration ?? null,
          renderStart: entry.renderStart ?? null,
          styleAndLayoutStart: entry.styleAndLayoutStart ?? null,
          scripts: [...(entry.scripts ?? [])]
            .sort((a, b) => b.duration - a.duration)
            .slice(0, 5)
            .map((s) => ({
              invoker: s.invoker ?? '',
              sourceURL: s.sourceURL ?? '',
              sourceFunctionName: s.sourceFunctionName ?? '',
              duration: s.duration,
            })),
          canvasFrames: notes.filter((n) => n.time >= entry.startTime && n.time <= end),
        };
        records.push(record);
        if (records.length > maxRecords) records.shift();
        log(record);
      }
    });
    observer.observe({ type: observing, buffered: false });
  }

  return {
    observing,
    records,
    noteFrame(result, time) {
      notes.push({ time, scene: result.scene, overlay: result.overlay, ink: result.ink });
      if (notes.length > FRAME_NOTES) notes.shift();
    },
    stop() {
      observer?.disconnect();
      observer = null;
    },
  };
}
