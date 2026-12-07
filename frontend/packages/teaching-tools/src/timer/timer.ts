/**
 * Stopwatch and countdown timer engines.
 *
 * Time is always computed from timestamps (`now`, in ms from a monotonic clock
 * such as `performance.now()`), never by counting ticks. A widget can render at
 * any frame rate, or be throttled in a background tab, without drifting.
 * All functions are pure: pass `now` in, get new state out.
 */

export type ClockStatus = 'idle' | 'running' | 'paused';

export interface StopwatchState {
  readonly status: ClockStatus;
  /** Timestamp of the last start/resume while running; null otherwise. */
  readonly startedAt: number | null;
  /** Elapsed time banked from previous running periods. */
  readonly accumulatedMs: number;
  /** Elapsed time at each lap, oldest first. */
  readonly laps: readonly number[];
}

export const initialStopwatch: StopwatchState = {
  status: 'idle',
  startedAt: null,
  accumulatedMs: 0,
  laps: [],
};

export function stopwatchElapsed(s: StopwatchState, now: number): number {
  return s.status === 'running' && s.startedAt !== null
    ? s.accumulatedMs + Math.max(0, now - s.startedAt)
    : s.accumulatedMs;
}

/** Start from idle, or resume from paused. No-op while running. */
export function startStopwatch(s: StopwatchState, now: number): StopwatchState {
  if (s.status === 'running') return s;
  return { ...s, status: 'running', startedAt: now };
}

export function pauseStopwatch(s: StopwatchState, now: number): StopwatchState {
  if (s.status !== 'running') return s;
  return { ...s, status: 'paused', startedAt: null, accumulatedMs: stopwatchElapsed(s, now) };
}

export const resetStopwatch = (): StopwatchState => initialStopwatch;

/** Record a lap at the current elapsed time. Only while running. */
export function lapStopwatch(s: StopwatchState, now: number): StopwatchState {
  if (s.status !== 'running') return s;
  return { ...s, laps: [...s.laps, stopwatchElapsed(s, now)] };
}

/** Individual lap durations (difference between consecutive lap marks). */
export function lapSplits(laps: readonly number[]): number[] {
  return laps.map((t, i) => t - (laps[i - 1] ?? 0));
}

export type CountdownStatus = ClockStatus | 'finished';

export interface CountdownState {
  readonly status: CountdownStatus;
  readonly durationMs: number;
  readonly startedAt: number | null;
  readonly accumulatedMs: number;
}

/** Common classroom presets. */
export const TIMER_PRESETS_MS: readonly number[] = [
  30_000, 60_000, 120_000, 300_000, 600_000, 900_000,
];

/** Longest countdown accepted: 24 hours. */
export const MAX_COUNTDOWN_MS = 24 * 60 * 60 * 1000;

export function createCountdown(durationMs: number): CountdownState {
  return {
    status: 'idle',
    durationMs: clampDuration(durationMs),
    startedAt: null,
    accumulatedMs: 0,
  };
}

const clampDuration = (ms: number): number =>
  Number.isFinite(ms) ? Math.min(MAX_COUNTDOWN_MS, Math.max(0, Math.round(ms))) : 0;

function countdownElapsed(s: CountdownState, now: number): number {
  return s.status === 'running' && s.startedAt !== null
    ? s.accumulatedMs + Math.max(0, now - s.startedAt)
    : s.accumulatedMs;
}

export function countdownRemaining(s: CountdownState, now: number): number {
  return Math.max(0, s.durationMs - countdownElapsed(s, now));
}

export function startCountdown(s: CountdownState, now: number): CountdownState {
  if (s.status === 'running' || s.status === 'finished' || s.durationMs <= 0) return s;
  return { ...s, status: 'running', startedAt: now };
}

export function pauseCountdown(s: CountdownState, now: number): CountdownState {
  if (s.status !== 'running') return s;
  const elapsed = countdownElapsed(s, now);
  if (elapsed >= s.durationMs)
    return { ...s, status: 'finished', startedAt: null, accumulatedMs: s.durationMs };
  return { ...s, status: 'paused', startedAt: null, accumulatedMs: elapsed };
}

/** Back to the full duration, stopped. */
export const resetCountdown = (s: CountdownState): CountdownState => createCountdown(s.durationMs);

/** Change the duration. Allowed only when not running; resets progress. */
export function setCountdownDuration(s: CountdownState, durationMs: number): CountdownState {
  if (s.status === 'running') return s;
  return createCountdown(durationMs);
}

/** Add (or with a negative value, remove) time from a countdown in any state. */
export function addCountdownTime(s: CountdownState, deltaMs: number, now: number): CountdownState {
  const remaining = countdownRemaining(s, now);
  const newRemaining = clampDuration(remaining + deltaMs);
  const elapsed = countdownElapsed(s, now);
  const durationMs = clampDuration(elapsed + newRemaining);
  if (s.status === 'finished') {
    return newRemaining > 0 ? { ...createCountdown(newRemaining) } : s;
  }
  return { ...s, durationMs };
}

/**
 * Advance status. Call on each animation frame or interval. Returns the new state
 * and whether the countdown finished during this call, so the widget can play
 * its alert exactly once.
 */
export function tickCountdown(
  s: CountdownState,
  now: number,
): { state: CountdownState; justFinished: boolean } {
  if (s.status !== 'running' || countdownRemaining(s, now) > 0)
    return { state: s, justFinished: false };
  return {
    state: { ...s, status: 'finished', startedAt: null, accumulatedMs: s.durationMs },
    justFinished: true,
  };
}

export interface ClockFormatOptions {
  /** Append tenths of a second (stopwatch style). */
  readonly tenths?: boolean;
  /** 'floor' for stopwatches; 'ceil' for countdowns so "0:01" shows until time is truly up. Default 'floor'. */
  readonly rounding?: 'floor' | 'ceil';
}

/** "m:ss", "h:mm:ss", or with tenths "m:ss.t". */
export function formatClock(ms: number, options: ClockFormatOptions = {}): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const unit = options.tenths ? 100 : 1000;
  const units =
    options.rounding === 'ceil' ? Math.ceil(safe / unit - 1e-9) : Math.floor(safe / unit + 1e-9);
  const totalSeconds = options.tenths ? Math.floor(units / 10) : units;
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, '0');
  const base = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  return options.tenths ? `${base}.${units % 10}` : base;
}

/** Spoken form for screen-reader live regions: "5 minutes 30 seconds". */
export function describeDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000 - 1e-9));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const part = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (h) parts.push(part(h, 'hour'));
  if (m) parts.push(part(m, 'minute'));
  if (s || parts.length === 0) parts.push(part(s, 'second'));
  return parts.join(' ');
}

/**
 * Parse typed durations: "90" (seconds), "5:00", "1:30:00", "2m", "1m30s", "1h 5m".
 * Returns milliseconds, or null if the text is not a valid duration.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (t === '') return null;
  let seconds: number | null = null;
  if (/^\d+(\.\d+)?$/.test(t)) {
    seconds = Number(t);
  } else if (/^\d+(:\d{1,2}){1,2}$/.test(t)) {
    const parts = t.split(':').map(Number);
    if (parts.slice(1).some((p) => p >= 60)) return null;
    seconds = parts.reduce((acc, p) => acc * 60 + p, 0);
  } else {
    const m =
      /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m)?\s*(?:(\d+(?:\.\d+)?)\s*s)?$/.exec(t);
    if (m && (m[1] || m[2] || m[3])) {
      seconds = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
    }
  }
  if (seconds === null || !Number.isFinite(seconds)) return null;
  const ms = Math.round(seconds * 1000);
  return ms > MAX_COUNTDOWN_MS ? null : ms;
}

/**
 * Screen-reader announcement points for a running countdown (accessibility.md S5): every whole
 * minute left, then 30 s and 10 s. Returns the checkpoint crossed between two readings of the
 * remaining time, the latest one if a late tick crossed several, or null. Time up is separate
 * (`tickCountdown(...).justFinished`).
 */
export function crossedCheckpoint(previousMs: number, remainingMs: number): number | null {
  if (remainingMs <= 0 || remainingMs >= previousMs) return null;
  for (const t of [10_000, 30_000]) if (remainingMs <= t && t < previousMs) return t;
  const minute = Math.ceil(remainingMs / 60_000) * 60_000;
  return minute < previousMs ? minute : null;
}
