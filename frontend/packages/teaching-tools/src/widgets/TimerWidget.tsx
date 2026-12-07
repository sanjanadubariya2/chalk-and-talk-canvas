import { Button, Field, Input, Switch } from '@cat/ui';
import { useEffect, useRef, useState } from 'react';
import {
  TIMER_PRESETS_MS,
  addCountdownTime,
  countdownRemaining,
  createCountdown,
  crossedCheckpoint,
  describeDuration,
  formatClock,
  parseDuration,
  pauseCountdown,
  resetCountdown,
  setCountdownDuration,
  startCountdown,
  tickCountdown,
  type CountdownState,
} from '../timer/timer';
import { canChime, createChime, defaultNow, useClock, type Chime, type Now } from './use-clock';
import { WidgetFrame, type WidgetChromeProps } from './WidgetFrame';

export interface TimerWidgetProps extends WidgetChromeProps {
  /** Time source; tests pass a fake. Default `performance.now()`. */
  readonly now?: Now;
  /** Starting duration. Default 5 minutes. */
  readonly initialDurationMs?: number;
}

/**
 * Countdown timer (A4-T1). Time is computed from timestamps, never by counting ticks. The polite
 * live region speaks on start, pause, reset and at the accessibility.md S5 points (each whole
 * minute, 30 s, 10 s), not every second; "Time's up" is an alert, given once. The chime is off
 * until the teacher turns the sound switch on, which is the user gesture browsers need for audio.
 */
export function TimerWidget({
  onClose,
  framed,
  now = defaultNow,
  initialDurationMs = 5 * 60_000,
}: TimerWidgetProps) {
  const [timer, setTimer] = useState<CountdownState>(() => createCountdown(initialDurationMs));
  const [announcement, setAnnouncement] = useState('');
  const [timeUp, setTimeUp] = useState(false);
  const [durationText, setDurationText] = useState(() => formatClock(initialDurationMs));
  const [durationError, setDurationError] = useState<string | undefined>(undefined);
  const [sound, setSound] = useState(false);
  const [soundAvailable] = useState(canChime);
  const chime = useRef<Chime | null>(null);
  /** Remaining time at the last tick, to find the S5 checkpoint each tick crosses. */
  const lastRemaining = useRef(timer.durationMs);
  const latest = useRef(timer);
  useEffect(() => {
    latest.current = timer;
  });

  const onTick = (t: number) => {
    const current = latest.current;
    if (current.status !== 'running') return;
    const { state, justFinished } = tickCountdown(current, t);
    if (justFinished) {
      latest.current = state;
      setTimer(state);
      setTimeUp(true);
      chime.current?.play();
      return;
    }
    const left = countdownRemaining(current, t);
    const checkpoint = crossedCheckpoint(lastRemaining.current, left);
    lastRemaining.current = left;
    if (checkpoint !== null) setAnnouncement(`${describeDuration(checkpoint)} left`);
  };

  const time = useClock(timer.status === 'running', now, onTick);
  const remaining = countdownRemaining(timer, time);

  useEffect(() => () => chime.current?.close(), []);

  const start = () => {
    const left = countdownRemaining(timer, now());
    lastRemaining.current = left;
    setTimer(startCountdown(timer, now()));
    setAnnouncement(`Timer started, ${describeDuration(left)} left`);
  };
  const pause = () => {
    const t = pauseCountdown(timer, now());
    setTimer(t);
    setAnnouncement(`Paused, ${describeDuration(countdownRemaining(t, now()))} left`);
  };
  const reset = () => {
    setTimer(resetCountdown(timer));
    setTimeUp(false);
    setAnnouncement(`Reset to ${describeDuration(timer.durationMs)}`);
  };
  const addMinute = () => {
    const t = addCountdownTime(timer, 60_000, now());
    lastRemaining.current = countdownRemaining(t, now());
    setTimer(t);
    setTimeUp(false);
    setAnnouncement('Added 1 minute');
  };
  const setDuration = (ms: number) => {
    setTimer(setCountdownDuration(timer, ms));
    setTimeUp(false);
    setDurationText(formatClock(ms));
    setDurationError(undefined);
    setAnnouncement(`Timer set to ${describeDuration(ms)}`);
  };
  const applyTyped = () => {
    const ms = parseDuration(durationText);
    if (ms === null || ms <= 0) {
      setDurationError('Enter a time such as 5:00, 90 or 2m 30s');
      return;
    }
    setDuration(ms);
  };
  const toggleSound = (on: boolean) => {
    setSound(on);
    if (on) chime.current ??= createChime();
  };

  const running = timer.status === 'running';
  return (
    <WidgetFrame
      title="Timer"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <div
        role="timer"
        aria-label={`${describeDuration(remaining)} left`}
        dir="ltr"
        className="text-center font-mono text-4xl tabular-nums [unicode-bidi:isolate]"
      >
        {formatClock(remaining, { rounding: 'ceil' })}
      </div>
      <p aria-live="polite" aria-atomic="true" className="min-h-5 text-center text-sm">
        {timeUp ? '' : announcement}
      </p>
      <p role="alert" className="text-center text-lg font-bold">
        {timeUp ? "Time's up" : ''}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {running ? (
          <Button type="button" onClick={pause}>
            Pause
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            onClick={start}
            disabled={timer.status === 'finished' || timer.durationMs <= 0}
          >
            {timer.status === 'paused' ? 'Resume' : 'Start'}
          </Button>
        )}
        <Button type="button" variant="secondary" onClick={reset}>
          Reset
        </Button>
        <Button type="button" variant="secondary" aria-label="Add 1 minute" onClick={addMinute}>
          +1 min
        </Button>
      </div>
      <div role="group" aria-label="Presets" className="flex flex-wrap justify-center gap-2">
        {TIMER_PRESETS_MS.map((ms) => (
          <Button
            key={ms}
            type="button"
            size="sm"
            variant="ghost"
            disabled={running}
            aria-label={`Set to ${describeDuration(ms)}`}
            onClick={() => setDuration(ms)}
          >
            {formatClock(ms)}
          </Button>
        ))}
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          applyTyped();
        }}
      >
        <Field label="Duration" error={durationError} className="flex-1">
          {(control) => (
            <Input
              {...control}
              value={durationText}
              disabled={running}
              autoComplete="off"
              onChange={(e) => setDurationText(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" disabled={running}>
          Set
        </Button>
      </form>
      <div className="flex items-center gap-2 text-sm">
        <Switch
          checked={sound}
          onCheckedChange={toggleSound}
          disabled={!soundAvailable}
          aria-label="Play a chime when time is up"
        />
        <span aria-hidden="true">
          {soundAvailable ? 'Chime when time is up' : 'Sound is not available in this browser'}
        </span>
      </div>
    </WidgetFrame>
  );
}
