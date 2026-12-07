import { Button, Switch } from '@cat/ui';
import { useMemo, useRef, useState } from 'react';
import { formatNumber } from '../shared/number-format';
import { defaultNow, useClock, type Now } from '../widgets/use-clock';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import { GravityPicker, NumberField } from './controls';
import { frameInterval, prefersReducedMotion } from './motion';
import {
  GRAVITY,
  PROJECTILE_LIMITS,
  projectileAt,
  projectilePath,
  projectileResults,
  type GravityPreset,
  type ProjectileParams,
} from './physics';

export interface ProjectileWidgetProps extends WidgetChromeProps {
  readonly now?: Now;
  /** Default: the user's `prefers-reduced-motion` setting. */
  readonly reducedMotion?: boolean;
}

const STEP_SECONDS = 0.1;
const W = 400;
const H = 220;
const PAD = 16;

const fmt = (v: number) => formatNumber(v, 4);

/**
 * Projectile motion without air resistance (A4-T8, ADR-022 Type 3). Results are the closed-form
 * formulas; the flight is shown from timestamps. Not persisted.
 */
export function ProjectileWidget({
  onClose,
  framed,
  now = defaultNow,
  reducedMotion = prefersReducedMotion(),
}: ProjectileWidgetProps) {
  const [speed, setSpeed] = useState(20);
  const [angleDeg, setAngle] = useState(45);
  const [height, setHeight] = useState(0);
  const [gravityPreset, setGravityPreset] = useState<GravityPreset>('earth');
  const params: ProjectileParams = useMemo(
    () => ({ speed, angleDeg, height, gravity: GRAVITY[gravityPreset] }),
    [speed, angleDeg, height, gravityPreset],
  );
  const results = projectileResults(params);
  const path = useMemo(() => projectilePath(params, 120), [params]);
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const last = useRef(0);
  /** Flight time shown, s. A ref as well as state, so ticks that fire together all count. */
  const simT = useRef(0);
  const show = (value: number) => {
    simT.current = value;
    setT(value);
  };

  const landed = () =>
    `Landed after ${fmt(results.flightTime)} seconds, ${fmt(results.range)} metres away`;

  useClock(
    running,
    now,
    (time) => {
      const dt = (time - last.current) / 1000;
      last.current = time;
      const next = Math.min(results.flightTime, simT.current + dt);
      show(next);
      if (next >= results.flightTime) {
        setRunning(false);
        setAnnouncement(landed());
      }
    },
    frameInterval({ lowPower, reducedMotion }),
  );

  const reset = () => {
    setRunning(false);
    show(0);
  };
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      reset();
    };

  // Picture: uniform scale so the shape of the path is true.
  const scale = Math.min(
    (W - 2 * PAD) / Math.max(results.range, 1),
    (H - 2 * PAD) / Math.max(results.maxHeight, 1),
  );
  const toSvg = (p: { x: number; y: number }) => ({
    x: PAD + p.x * scale,
    y: H - PAD - p.y * scale,
  });
  const d = path
    .map(toSvg)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const ball = toSvg(projectileAt(params, t));
  const at = projectileAt(params, t);
  const finished = t >= results.flightTime;

  return (
    <WidgetFrame
      title="Projectile simulation"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Projectile at ${fmt(at.x)} metres across and ${fmt(at.y)} metres up, ${fmt(t)} seconds after launch`}
        className="block h-48 w-full text-text"
      >
        <line x1={0} y1={H - PAD} x2={W} y2={H - PAD} stroke="currentColor" strokeWidth={2} />
        {height > 0 && (
          <rect
            x={PAD - 6}
            y={toSvg({ x: 0, y: height }).y}
            width={12}
            height={height * scale}
            fill="currentColor"
            fillOpacity={0.25}
          />
        )}
        <path d={d} fill="none" stroke="currentColor" strokeOpacity={0.5} strokeDasharray="4 4" />
        <circle cx={ball.x} cy={ball.y} r={6} className="fill-primary" />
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
              setAnnouncement(`Paused at ${fmt(t)} seconds`);
            }}
          >
            Pause
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            disabled={finished}
            onClick={() => {
              last.current = now();
              setRunning(true);
              setAnnouncement(t > 0 ? 'Resumed' : 'Launched');
            }}
          >
            {t > 0 ? 'Resume' : 'Launch'}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          disabled={running || finished}
          aria-label={`Step ${formatNumber(STEP_SECONDS)} seconds`}
          onClick={() => {
            const next = Math.min(results.flightTime, simT.current + STEP_SECONDS);
            show(next);
            if (next >= results.flightTime) setAnnouncement(landed());
          }}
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
          label="Launch speed"
          unit="m/s"
          value={speed}
          min={0.1}
          max={PROJECTILE_LIMITS.maxSpeed}
          step={0.5}
          onChange={edit(setSpeed)}
        />
        <NumberField
          label="Launch angle"
          unit="degrees"
          value={angleDeg}
          min={PROJECTILE_LIMITS.minAngleDeg}
          max={PROJECTILE_LIMITS.maxAngleDeg}
          step={1}
          onChange={edit(setAngle)}
        />
        <NumberField
          label="Launch height"
          unit="m"
          value={height}
          min={0}
          max={PROJECTILE_LIMITS.maxHeight}
          step={0.5}
          onChange={edit(setHeight)}
        />
        <GravityPicker value={gravityPreset} onChange={edit(setGravityPreset)} />
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
        <dt>Flight time</dt>
        <dd>{fmt(results.flightTime)} s</dd>
        <dt>Range</dt>
        <dd>{fmt(results.range)} m</dd>
        <dt>Maximum height</dt>
        <dd>{fmt(results.maxHeight)} m</dd>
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
