import { Button } from '@cat/ui';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  INITIAL_SPOT,
  SPOT_LIMITS,
  clampSpot,
  describeSpot,
  spotKey,
  spotPixels,
  type SpotState,
} from './model';
import type { BoardOverlayProps } from './types';

/**
 * Spotlight (A4-T9, CR-A4-7): darkens the board except a movable circle. Only the ring and the
 * toolbar take the pointer; the dark area and the hole pass input through to the board. Drag the
 * ring to move it; arrow keys move it, `+` and `−` resize it, Home centres it, Esc closes it.
 */
export function Spotlight({ width, height, onClose, focusBoard }: BoardOverlayProps) {
  const id = useId();
  const maskId = `${id}-mask`.replace(/:/g, '');
  const root = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<SpotState>(INITIAL_SPOT);
  const [said, setSaid] = useState('');
  const drag = useRef<{ x: number; y: number; start: SpotState } | null>(null);

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);

  const close = () => {
    onClose();
    focusBoard();
  };
  const update = (next: SpotState, announce: boolean) => {
    setSpot(next);
    if (announce) setSaid(describeSpot(next));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const next = spotKey(spot, e.key, e.shiftKey);
    if (next) {
      e.preventDefault();
      e.stopPropagation();
      update(next, true);
    }
  };

  const onPointerDown = (e: PointerEvent<SVGCircleElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: spot };
  };
  const onPointerMove = (e: PointerEvent<SVGCircleElement>) => {
    const d = drag.current;
    if (!d) return;
    update(
      clampSpot({
        ...d.start,
        cx: d.start.cx + (e.clientX - d.x) / Math.max(1, width),
        cy: d.start.cy + (e.clientY - d.y) / Math.max(1, height),
      }),
      false,
    );
  };
  const onPointerUp = () => {
    if (drag.current) setSaid(describeSpot(spot));
    drag.current = null;
  };

  const p = spotPixels(spot, width, height);
  return (
    <div
      ref={root}
      role="group"
      aria-label="Spotlight. Arrow keys move it, plus and minus change its size, Home centres it, Escape closes it."
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="absolute inset-0 outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-yellow-400"
      style={{ pointerEvents: 'none' }}
    >
      <svg
        width={width}
        height={height}
        className="absolute inset-0"
        aria-hidden="true"
        style={{ pointerEvents: 'none' }}
      >
        <defs>
          <mask id={maskId}>
            <rect x={0} y={0} width={width} height={height} fill="white" />
            <circle cx={p.x} cy={p.y} r={p.r} fill="black" />
          </mask>
        </defs>
        <rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill="rgb(2 6 23 / 0.8)"
          mask={`url(#${maskId})`}
        />
        <circle cx={p.x} cy={p.y} r={p.r} fill="none" stroke="#FACC15" strokeWidth={3} />
        <circle
          data-testid="spotlight-ring"
          cx={p.x}
          cy={p.y}
          r={p.r}
          fill="none"
          stroke="transparent"
          strokeWidth={28}
          style={{ pointerEvents: 'stroke', cursor: 'move', touchAction: 'none' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </svg>
      <div
        className="absolute right-2 top-2 flex gap-1 rounded-lg bg-white/95 p-1 shadow"
        style={{ pointerEvents: 'auto' }}
      >
        <Button
          type="button"
          size="md"
          variant="secondary"
          disabled={spot.r <= SPOT_LIMITS.minR}
          onClick={() => update(clampSpot({ ...spot, r: spot.r / SPOT_LIMITS.grow }), true)}
        >
          Smaller
        </Button>
        <Button
          type="button"
          size="md"
          variant="secondary"
          disabled={spot.r >= SPOT_LIMITS.maxR}
          onClick={() => update(clampSpot({ ...spot, r: spot.r * SPOT_LIMITS.grow }), true)}
        >
          Larger
        </Button>
        <Button type="button" size="md" variant="primary" onClick={close}>
          Close spotlight
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}
