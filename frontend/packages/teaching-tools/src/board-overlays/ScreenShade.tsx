import { Button } from '@cat/ui';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { INITIAL_SHADE, describeShade, shadeAt, shadeKey, type ShadeState } from './model';
import type { BoardOverlayProps } from './types';

/**
 * Screen shade (A4-T9, CR-A4-7): covers the board and reveals it step by step, from the top or
 * from the left. The shade blocks input only where it covers the board; the revealed part passes
 * input through. Drag the shade to move its edge; arrow keys move it, Home covers everything, End
 * reveals everything, Esc closes it.
 */
export function ScreenShade({
  width,
  height,
  onClose,
  focusBoard,
  reducedMotion,
}: BoardOverlayProps) {
  const root = useRef<HTMLDivElement>(null);
  const [shade, setShade] = useState<ShadeState>(INITIAL_SHADE);
  const [said, setSaid] = useState('');
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);

  const close = () => {
    onClose();
    focusBoard();
  };
  const update = (next: ShadeState, announce: boolean) => {
    setShade(next);
    if (announce) setSaid(describeShade(next));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const next = shadeKey(shade, e.key, e.shiftKey);
    if (next) {
      e.preventDefault();
      e.stopPropagation();
      update(next, true);
    }
  };

  const at = (e: PointerEvent<HTMLElement>) => {
    const box = root.current?.getBoundingClientRect();
    return shadeAt(shade, e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0), width, height);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) update(at(e), false);
  };
  const onPointerUp = () => {
    if (dragging) setSaid(describeShade(shade));
    setDragging(false);
  };

  const top = shade.from === 'top';
  const edge = shade.revealed * (top ? height : width);
  const transition = reducedMotion || dragging ? 'none' : 'top 150ms ease-out, left 150ms ease-out';
  const label = top ? 'Drag down to reveal' : 'Drag right to reveal';

  return (
    <div
      ref={root}
      role="group"
      aria-label={`Screen shade. ${top ? 'Down and up arrows' : 'Right and left arrows'} reveal and cover, Home covers everything, End reveals everything, Escape closes it.`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="absolute inset-0 overflow-hidden outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-yellow-400"
      style={{ pointerEvents: 'none' }}
    >
      <div
        data-testid="screen-shade"
        className="absolute flex items-start justify-center bg-slate-800 text-white"
        style={{
          pointerEvents: shade.revealed >= 1 ? 'none' : 'auto',
          touchAction: 'none',
          cursor: top ? 'ns-resize' : 'ew-resize',
          top: top ? edge : 0,
          left: top ? 0 : edge,
          right: 0,
          bottom: 0,
          transition,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          aria-hidden="true"
          className={
            top
              ? 'mt-2 h-1.5 w-16 rounded-full bg-white/70'
              : 'absolute left-2 top-1/2 h-16 w-1.5 -translate-y-1/2 rounded-full bg-white/70'
          }
        />
        <p
          aria-hidden="true"
          className="absolute inset-x-0 top-1/2 text-center text-lg font-semibold"
        >
          {label}
        </p>
      </div>
      <div
        className="absolute right-2 top-2 flex gap-1 rounded-lg bg-white/95 p-1 shadow"
        style={{ pointerEvents: 'auto' }}
      >
        <Button
          type="button"
          size="md"
          variant="secondary"
          onClick={() => update({ from: top ? 'left' : 'top', revealed: shade.revealed }, true)}
        >
          {top ? 'Reveal from the left' : 'Reveal from the top'}
        </Button>
        <Button type="button" size="md" variant="primary" onClick={close}>
          Close shade
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}
