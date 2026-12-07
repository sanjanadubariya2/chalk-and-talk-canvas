import { Button } from '@cat/ui';
import { useState } from 'react';
import {
  describeDuration,
  formatClock,
  initialStopwatch,
  lapSplits,
  lapStopwatch,
  pauseStopwatch,
  resetStopwatch,
  startStopwatch,
  stopwatchElapsed,
  type StopwatchState,
} from '../timer/timer';
import { defaultNow, useClock, type Now } from './use-clock';
import { WidgetFrame, type WidgetChromeProps } from './WidgetFrame';

export interface StopwatchWidgetProps extends WidgetChromeProps {
  /** Time source; tests pass a fake. Default `performance.now()`. */
  readonly now?: Now;
}

/**
 * Stopwatch (A4-T1). Elapsed time comes from timestamps. The live region speaks on pause and on
 * each lap only, so a screen reader is not flooded every tenth of a second.
 */
export function StopwatchWidget({ onClose, framed, now = defaultNow }: StopwatchWidgetProps) {
  const [watch, setWatch] = useState<StopwatchState>(initialStopwatch);
  const [announcement, setAnnouncement] = useState('');
  const running = watch.status === 'running';
  const time = useClock(running, now);
  const elapsed = stopwatchElapsed(watch, time);
  const splits = lapSplits(watch.laps);

  return (
    <WidgetFrame
      title="Stopwatch"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <div
        role="timer"
        aria-label={describeDuration(elapsed)}
        dir="ltr"
        className="text-center font-mono text-4xl tabular-nums [unicode-bidi:isolate]"
      >
        {formatClock(elapsed, { tenths: true })}
      </div>
      <p aria-live="polite" aria-atomic="true" className="min-h-5 text-center text-sm">
        {announcement}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {running ? (
          <Button
            type="button"
            onClick={() => {
              const t = pauseStopwatch(watch, now());
              setWatch(t);
              setAnnouncement(`Paused at ${describeDuration(stopwatchElapsed(t, now()))}`);
            }}
          >
            Pause
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setWatch(startStopwatch(watch, now()));
              setAnnouncement('Started');
            }}
          >
            {watch.status === 'paused' ? 'Resume' : 'Start'}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          disabled={!running}
          onClick={() => {
            const t = lapStopwatch(watch, now());
            setWatch(t);
            setAnnouncement(
              `Lap ${t.laps.length}: ${describeDuration(lapSplits(t.laps).at(-1) ?? 0)}`,
            );
          }}
        >
          Lap
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setWatch(resetStopwatch());
            setAnnouncement('Reset');
          }}
        >
          Reset
        </Button>
      </div>
      {splits.length > 0 && (
        <ol aria-label="Laps" className="grid gap-1 text-sm tabular-nums">
          {splits.map((ms, i) => (
            <li key={i} className="flex justify-between">
              <span>Lap {i + 1}</span>
              <span>{formatClock(ms, { tenths: true })}</span>
            </li>
          ))}
        </ol>
      )}
    </WidgetFrame>
  );
}
