import { Button, Switch } from '@cat/ui';
import { useMemo, useRef, useState } from 'react';
import { formatNumber } from '../shared/number-format';
import { defaultNow, useClock, type Now } from '../widgets/use-clock';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import { GravityPicker, NumberField } from './controls';
import { frameInterval, prefersReducedMotion } from './motion';
import {
  GRAVITY,
  PENDULUM_LIMITS,
  exactPeriod,
  measuredPeriod,
  pendulumAdvance,
  pendulumStart,
  smallAnglePeriod,
  type GravityPreset,
  type PendulumParams,
  type PendulumState,
} from './physics';

export interface PendulumWidgetProps extends WidgetChromeProps {
  readonly now?: Now;
  /** Default: the user's `prefers-reduced-motion` setting. */
  readonly reducedMotion?: boolean;
}

/** Simulation seconds per press of Step. */
const STEP_SECONDS = 0.1;
const DEG = 180 / Math.PI;

/**
 * Simple pendulum (A4-T8, ADR-022 Type 3). The motion is integrated with RK4 in fixed 1 ms steps
 * from timestamps, so it does not depend on the frame rate. The measured period is compared with
 * the small-angle formula 2π√(L/g) and the exact period. Not persisted.
 */
export function PendulumWidget({
  onClose,
  framed,
  now = defaultNow,
  reducedMotion = prefersReducedMotion(),
}: PendulumWidgetProps) {
  const [length, setLength] = useState(1);
  const [amplitudeDeg, setAmplitude] = useState(20);
  const [gravityPreset, setGravityPreset] = useState<GravityPreset>('earth');
  const params: PendulumParams = useMemo(
    () => ({ length, amplitudeDeg, gravity: GRAVITY[gravityPreset] }),
    [length, amplitudeDeg, gravityPreset],
  );
  const [state, setState] = useState<PendulumState>(() => pendulumStart(params));
  const [running, setRunning] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const last = useRef(0);

  useClock(
    running,
    now,
    (t) => {
      const dt = (t - last.current) / 1000;
      last.current = t;
      setState((s) => pendulumAdvance(s, params, dt));
    },
    frameInterval({ lowPower, reducedMotion }),
  );

  const reset = (p: PendulumParams = params) => {
    setRunning(false);
    setState(pendulumStart(p));
  };
  const change = (next: Partial<PendulumParams> & { preset?: GravityPreset }) => {
    const p = {
      length: next.length ?? length,
      amplitudeDeg: next.amplitudeDeg ?? amplitudeDeg,
      gravity: GRAVITY[next.preset ?? gravityPreset],
    };
    if (next.length !== undefined) setLength(next.length);
    if (next.amplitudeDeg !== undefined) setAmplitude(next.amplitudeDeg);
    if (next.preset !== undefined) setGravityPreset(next.preset);
    reset(p);
  };

  const formula = smallAnglePeriod(params);
  const exact = exactPeriod(params);
  const measured = useMemo(() => measuredPeriod(params), [params]);
  const angle = state.theta * DEG;

  // Picture: pivot at the top, a rod of fixed drawn length, the bob.
  const pivot = { x: 100, y: 12 };
  const rod = 140;
  const bob = {
    x: pivot.x + rod * Math.sin(state.theta),
    y: pivot.y + rod * Math.cos(state.theta),
  };

  return (
    <WidgetFrame
      title="Pendulum simulation"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <svg
        viewBox="0 0 200 180"
        role="img"
        aria-label={`Pendulum at ${formatNumber(Math.round(angle))} degrees, ${formatNumber(Math.round(state.t * 10) / 10)} seconds after release`}
        className="mx-auto block h-44 w-full max-w-xs text-text"
      >
        <line x1={60} y1={pivot.y} x2={140} y2={pivot.y} stroke="currentColor" strokeWidth={3} />
        <line
          x1={pivot.x}
          y1={pivot.y}
          x2={pivot.x}
          y2={pivot.y + rod + 14}
          stroke="currentColor"
          strokeOpacity={0.3}
          strokeDasharray="3 3"
        />
        <line
          x1={pivot.x}
          y1={pivot.y}
          x2={bob.x}
          y2={bob.y}
          stroke="currentColor"
          strokeWidth={2}
        />
        <circle cx={bob.x} cy={bob.y} r={10} className="fill-primary" />
      </svg>
      <p aria-live="polite" aria-atomic="true" className="min-h-5 text-center text-sm">
        {announcement}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {running ? (
          <Button
            type="button"
            onClick={() => {
              setRunning(false);
              setAnnouncement(`Paused at ${formatNumber(Math.round(angle))} degrees`);
            }}
          >
            Pause
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              last.current = now();
              setRunning(true);
              setAnnouncement('Swinging');
            }}
          >
            {state.t > 0 ? 'Resume' : 'Release'}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          disabled={running}
          aria-label={`Step ${formatNumber(STEP_SECONDS)} seconds`}
          onClick={() => setState((s) => pendulumAdvance(s, params, STEP_SECONDS))}
        >
          Step
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            reset();
            setAnnouncement('Reset');
          }}
        >
          Reset
        </Button>
      </div>
      <div className="grid gap-2">
        <NumberField
          label="Length"
          unit="m"
          value={length}
          min={PENDULUM_LIMITS.minLength}
          max={PENDULUM_LIMITS.maxLength}
          step={0.1}
          onChange={(v) => change({ length: v })}
        />
        <NumberField
          label="Release angle"
          unit="degrees"
          value={amplitudeDeg}
          min={1}
          max={PENDULUM_LIMITS.maxAmplitudeDeg}
          step={1}
          onChange={(v) => change({ amplitudeDeg: v })}
        />
        <GravityPicker value={gravityPreset} onChange={(preset) => change({ preset })} />
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
        <dt>Period from 2π√(L/g)</dt>
        <dd>{formatNumber(formula, 4)} s</dd>
        <dt>Exact period at this angle</dt>
        <dd>{formatNumber(exact, 4)} s</dd>
        <dt>Period measured in the simulation</dt>
        <dd>{Number.isFinite(measured) ? `${formatNumber(measured, 4)} s` : '—'}</dd>
      </dl>
      <div className="flex items-center gap-2 text-sm">
        <Switch checked={lowPower} onCheckedChange={setLowPower} aria-label="Low-power mode" />
        <span aria-hidden="true">Low-power mode (fewer frames)</span>
      </div>
      {reducedMotion && (
        <p className="text-xs text-text-subtle">
          Reduced motion is on: the picture moves once a second. Use Step to go frame by frame.
        </p>
      )}
    </WidgetFrame>
  );
}
