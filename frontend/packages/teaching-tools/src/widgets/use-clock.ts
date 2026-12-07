import { useEffect, useRef, useState } from 'react';

/** Time source in milliseconds. `performance.now()` by default; tests pass their own. */
export type Now = () => number;

export const defaultNow: Now = () => performance.now();

/**
 * Re-renders every `intervalMs` while `running`, and returns the current time. `onTick` runs on
 * each interval with that time. The widgets compute what they show from timestamps (src/timer),
 * so a late or skipped tick never drifts the clock.
 */
export function useClock(
  running: boolean,
  now: Now,
  onTick?: (time: number) => void,
  intervalMs = 100,
): number {
  const [time, setTime] = useState(now);
  const tick = useRef(onTick);
  useEffect(() => {
    tick.current = onTick;
  });
  useEffect(() => {
    setTime(now());
    if (!running) return undefined;
    const id = setInterval(() => {
      const t = now();
      setTime(t);
      tick.current?.(t);
    }, intervalMs);
    return () => clearInterval(id);
  }, [running, now, intervalMs]);
  return time;
}

/** A short chime through Web Audio. */
export interface Chime {
  play(): void;
  close(): void;
}

/** True where Web Audio exists. */
export function canChime(): boolean {
  return typeof (globalThis as { AudioContext?: unknown }).AudioContext === 'function';
}

/**
 * Creates the chime. Call it only from a user gesture (the sound switch), as browsers require.
 * Returns null where Web Audio is not available.
 */
export function createChime(): Chime | null {
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  return {
    play() {
      const start = ctx.currentTime;
      for (const [i, freq] of [880, 660, 880].entries()) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.2, start + i * 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, start + i * 0.25 + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start + i * 0.25);
        osc.stop(start + i * 0.25 + 0.23);
      }
    },
    close() {
      void ctx.close();
    },
  };
}
