import { IconButton, Icons } from '@cat/ui';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { coarseTarget } from '../board/explain-unavailable';
import { useAppT } from '../i18n/use-app-t';
import {
  TITLE_BAR_ESTIMATE,
  clampPosition,
  useWindows,
  type Size,
  type ToolWindowState,
} from './window-store';

export interface ToolWindowProps {
  window: ToolWindowState;
  icon: ReactNode;
  /** The board area the window must stay inside, in CSS px. */
  getBounds: () => Size;
  children: ReactNode;
}

const STEP = 10;
const BIG_STEP = 50;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * A non-modal floating window. Drag it by the title bar with mouse, pen or touch (Pointer Events),
 * or move it with the arrow keys on its move handle (Shift for bigger steps). It stays inside the
 * board area, comes to the front when used, and can be minimised to its title bar or closed.
 */
export function ToolWindow({ window: w, icon, getBounds, children }: ToolWindowProps) {
  const ref = useRef<HTMLElement>(null);
  const grip = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ pointerId: number; dx: number; dy: number } | null>(null);
  const titleId = useId();
  const hintId = useId();
  const { id, title, x, y, width, minimised } = w;
  const t = useAppT();

  const size = (): Size => {
    const rect = ref.current?.getBoundingClientRect();
    return {
      width: rect?.width || width,
      height: rect?.height || TITLE_BAR_ESTIMATE,
    };
  };
  const moveTo = (to: { x: number; y: number }) =>
    useWindows.getState().move(id, to, size(), getBounds());

  // Opening moves focus into the window, so keyboard users land where the content is.
  useEffect(() => {
    ref.current?.focus();
  }, []);

  // Keep the whole window inside the board area once its real size is known.
  useLayoutEffect(() => {
    const next = clampPosition({ x, y }, size(), getBounds());
    if (next.x !== x || next.y !== y) useWindows.getState().move(id, next, size(), getBounds());
  });

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    const button = (e.target as Element).closest('button');
    if (e.button !== 0 || (button && button !== grip.current)) return;
    e.preventDefault();
    drag.current = { pointerId: e.pointerId, dx: e.clientX - x, dy: e.clientY - y };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is an optimisation; moves still arrive while the pointer is over the title bar.
    }
  }
  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (d?.pointerId !== e.pointerId) return;
    moveTo({ x: e.clientX - d.dx, y: e.clientY - d.dy });
  }
  function endDrag(e: PointerEvent<HTMLElement>) {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }
  function onGripKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const dir = ARROWS[e.key];
    if (!dir) return;
    e.preventDefault();
    const step = e.shiftKey ? BIG_STEP : STEP;
    moveTo({ x: x + dir[0] * step, y: y + dir[1] * step });
  }
  function close() {
    const { returnFocusId } = w;
    useWindows.getState().close(id);
    if (returnFocusId) document.getElementById(returnFocusId)?.focus();
  }

  return (
    <section
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-window-id={id}
      className="pointer-events-auto absolute flex max-h-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-lg border border-border bg-surface-raised text-text shadow-lg outline-none"
      style={{ left: x, top: y, width, zIndex: w.z }}
      onPointerDownCapture={() => useWindows.getState().focus(id)}
      onFocusCapture={() => useWindows.getState().focus(id)}
    >
      <header
        className="flex min-h-[calc(var(--cat-control-h)+0.75rem)] shrink-0 cursor-grab touch-none items-center gap-1 border-b border-border px-1.5 select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <button
          ref={grip}
          type="button"
          aria-label={t('window.move', { title })}
          aria-describedby={hintId}
          onKeyDown={onGripKeyDown}
          className={`grid size-control shrink-0 cursor-grab place-items-center rounded-md text-text-muted hover:bg-hover [&_svg]:size-icon ${coarseTarget}`}
        >
          <Icons.GripVertical aria-hidden />
        </button>
        <span aria-hidden className="text-primary-text [&_svg]:size-[calc(var(--cat-icon)*0.9)]">
          {icon}
        </span>
        <h2 id={titleId} className="min-w-0 flex-1 truncate font-sans text-sm font-semibold">
          {title}
        </h2>
        <IconButton
          label={t(minimised ? 'window.restore' : 'window.minimise', { title })}
          icon={minimised ? <Icons.ChevronDown /> : <Icons.ChevronUp />}
          aria-expanded={!minimised}
          className={coarseTarget}
          onClick={() => useWindows.getState().setMinimised(id, !minimised)}
        />
        <IconButton
          label={t('window.close', { title })}
          icon={<Icons.X />}
          className={coarseTarget}
          onClick={close}
        />
      </header>
      <span id={hintId} hidden>
        {t('window.moveHint')}
      </span>
      <div hidden={minimised} className="min-h-0 flex-1 overflow-auto">
        {children}
      </div>
    </section>
  );
}
