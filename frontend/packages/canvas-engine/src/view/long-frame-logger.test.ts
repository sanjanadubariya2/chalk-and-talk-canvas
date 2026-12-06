import { describe, expect, it, vi } from 'vitest';
import {
  startLongFrameLogger,
  type LongFrameRecord,
  type PerformanceObserverLike,
} from './long-frame-logger';

function fakeObserver(supported: string[]) {
  const state: {
    callback: ((list: { getEntries(): PerformanceEntry[] }) => void) | null;
    observed: string | null;
    disconnected: boolean;
  } = { callback: null, observed: null, disconnected: false };
  const Ctor = class {
    static supportedEntryTypes = supported;
    constructor(cb: (list: { getEntries(): PerformanceEntry[] }) => void) {
      state.callback = cb;
    }
    observe(o: { type: string }) {
      state.observed = o.type;
    }
    disconnect() {
      state.disconnected = true;
    }
  } as unknown as PerformanceObserverLike;
  const emit = (...entries: object[]) =>
    state.callback?.({ getEntries: () => entries as PerformanceEntry[] });
  return { Ctor, state, emit };
}

describe('startLongFrameLogger', () => {
  it('prefers long-animation-frame and reports frames over the threshold with canvas context', () => {
    const obs = fakeObserver(['longtask', 'long-animation-frame']);
    const log = vi.fn<(r: LongFrameRecord) => void>();
    const logger = startLongFrameLogger({ PerformanceObserver: obs.Ctor, log, thresholdMs: 50 });
    expect(logger.observing).toBe('long-animation-frame');
    expect(obs.state.observed).toBe('long-animation-frame');

    logger.noteFrame({ scene: false, overlay: true, ink: true }, 990);
    logger.noteFrame({ scene: true, overlay: false, ink: false }, 1010);
    logger.noteFrame({ scene: false, overlay: false, ink: true }, 1200);
    obs.emit(
      { startTime: 0, duration: 30 },
      {
        startTime: 1000,
        duration: 129.7,
        blockingDuration: 79.7,
        renderStart: 1100,
        styleAndLayoutStart: 1105,
        scripts: [
          {
            invoker: 'FrameRequestCallback',
            sourceURL: 'a.js',
            sourceFunctionName: 'f',
            duration: 5,
          },
          { invoker: 'pointermove', sourceURL: 'b.js', sourceFunctionName: 'g', duration: 90 },
        ],
      },
    );
    expect(log).toHaveBeenCalledOnce();
    const record = log.mock.calls[0]?.[0];
    expect(record).toMatchObject({
      entryType: 'long-animation-frame',
      duration: 129.7,
      blockingDuration: 79.7,
      renderStart: 1100,
      canvasFrames: [{ time: 1010, scene: true, overlay: false, ink: false }],
    });
    expect(record?.scripts.map((s) => s.duration)).toEqual([90, 5]);
    expect(logger.records).toHaveLength(1);
    logger.stop();
    expect(obs.state.disconnected).toBe(true);
  });

  it('falls back to longtask, and to nothing when neither is supported', () => {
    const lt = fakeObserver(['longtask']);
    const logger = startLongFrameLogger({ PerformanceObserver: lt.Ctor, log: () => undefined });
    expect(logger.observing).toBe('longtask');
    lt.emit({ startTime: 5, duration: 60 });
    expect(logger.records[0]).toMatchObject({ entryType: 'longtask', blockingDuration: null });

    const none = startLongFrameLogger({ PerformanceObserver: fakeObserver([]).Ctor });
    expect(none.observing).toBeNull();
    none.noteFrame({ scene: true, overlay: true, ink: true }, 1);
    none.stop();
  });

  it('keeps a bounded number of records', () => {
    const obs = fakeObserver(['long-animation-frame']);
    const logger = startLongFrameLogger({
      PerformanceObserver: obs.Ctor,
      log: () => undefined,
      maxRecords: 2,
    });
    for (let i = 0; i < 5; i++) obs.emit({ startTime: i * 100, duration: 60 });
    expect(logger.records.map((r) => r.startTime)).toEqual([300, 400]);
  });

  it('logs to console.warn by default', () => {
    const obs = fakeObserver(['long-animation-frame']);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    startLongFrameLogger({ PerformanceObserver: obs.Ctor });
    obs.emit({ startTime: 0, duration: 75 });
    expect(warn).toHaveBeenCalledWith('[canvas] long frame 75.0 ms', expect.any(Object));
  });
});
