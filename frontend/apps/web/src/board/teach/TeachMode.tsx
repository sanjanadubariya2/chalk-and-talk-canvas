import type { EngineCore } from '@cat/canvas-engine';
import { Button, IconButton, Icons, cn } from '@cat/ui';
import { useEffect, useRef, type ReactNode } from 'react';
import { barClass } from '../bar-class';
import {
  CANVAS_TOOL_LABEL,
  useBoardRuntime,
  useCanvasTool,
  useSaveState,
  type CanvasToolId,
} from '../board-runtime';
import { useBoardUi } from '../board-ui-store';
import { handlesOwnKeys, usePageKeys, usePages } from '../pages/pages';
import { describeSaveState } from '../save-status';
import { SaveStatus } from '../SaveStatus';
import { TEACH_BUTTON_ID } from '../ids';

const TEACH_TOOLS = [
  ['pen', <Icons.PenLine key="pen" />],
  ['highlighter', <Icons.Highlighter key="highlighter" />],
  ['eraser', <Icons.Eraser key="eraser" />],
] as const satisfies readonly (readonly [CanvasToolId, ReactNode])[];

const isTeachTool = (tool: CanvasToolId) => TEACH_TOOLS.some(([id]) => id === tool);

const bigArrow =
  'pointer-events-auto size-16 rounded-full border border-border bg-surface/90 shadow-md [&_svg]:size-8';

/**
 * Teach mode (A1-T14, "Present"): the board fills the screen with only the pen, highlighter,
 * eraser and big page arrows. `[` and `]`, and Page Up and Page Down from a presentation clicker,
 * change page. Escape or "Stop teaching" ends it. Where the browser allows it, the board goes full
 * screen, and leaving full screen also ends Teach mode. The save status appears only when saving
 * needs attention (offline, an error, a conflict).
 */
export function TeachMode({ engine }: { engine: EngineCore }) {
  const pages = usePages(engine);
  usePageKeys(pages, { clicker: true });
  const tool = useCanvasTool((s) => s.tool);
  const setTool = useCanvasTool((s) => s.setTool);
  const setTeaching = useBoardUi((s) => s.setTeaching);
  const firstTool = useRef<HTMLButtonElement>(null);
  const { phase, runtime } = useBoardRuntime();
  const saveState = useSaveState(runtime);
  const localCopyWorks = runtime?.localCopyWorks ?? true;
  // The save status stays hidden while all is well, and shows up when saving needs attention.
  const saveTone = describeSaveState(phase, saveState, localCopyWorks).tone;
  const saveProblem = saveTone === 'warning' || saveTone === 'danger';

  // Start with a teaching tool, and with focus in the Teach bar rather than on nothing.
  useEffect(() => {
    if (!isTeachTool(useCanvasTool.getState().tool)) setTool('pen');
    firstTool.current?.focus();
    return () => {
      window.setTimeout(() => document.getElementById(TEACH_BUTTON_ID)?.focus(), 0);
    };
  }, [setTool]);

  // Escape ends Teach mode, unless focus is in a field, menu or dialog that uses Escape itself.
  // A tooltip that Escape closes on the way (it marks the event handled) does not count.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || handlesOwnKeys(e.target)) return;
      e.preventDefault();
      setTeaching(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setTeaching]);

  // Full screen where the browser allows it. In full screen the browser keeps Escape for itself
  // and leaves full screen, which ends Teach mode too.
  useEffect(() => {
    let entered = false;
    let active = true;
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(
        () => {
          entered = true;
          if (!active) void document.exitFullscreen().catch(() => undefined);
        },
        // Refused (no user gesture, a policy): Teach mode works without full screen.
        () => undefined,
      );
    }
    const onChange = () => {
      if (entered && !document.fullscreenElement) setTeaching(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      active = false;
      document.removeEventListener('fullscreenchange', onChange);
      if (entered && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [setTeaching]);

  if (!pages) return null;
  const previous = pages.order[pages.index - 1];
  const next = pages.order[pages.index + 1];
  const position = `Page ${String(pages.index + 1)} of ${String(pages.order.length)}`;

  return (
    <>
      <div className="pointer-events-none absolute inset-y-0 left-3 z-20 flex items-center">
        <IconButton
          label="Previous page"
          shortcut="["
          icon={<Icons.ChevronLeft />}
          tooltipSide="right"
          className={bigArrow}
          disabled={previous === undefined}
          onClick={() => {
            if (previous !== undefined) pages.choose(previous);
          }}
        />
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-3 z-20 flex items-center">
        <IconButton
          label="Next page"
          shortcut="]"
          icon={<Icons.ChevronRight />}
          tooltipSide="left"
          className={bigArrow}
          disabled={next === undefined}
          onClick={() => {
            if (next !== undefined) pages.choose(next);
          }}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center">
        <div
          role="toolbar"
          aria-label="Teach mode"
          className={cn(barClass, 'pointer-events-auto flex items-center gap-1 p-1.5')}
        >
          {TEACH_TOOLS.map(([id, icon], i) => (
            <IconButton
              key={id}
              {...(i === 0 ? { ref: firstTool } : {})}
              label={CANVAS_TOOL_LABEL[id]}
              icon={icon}
              pressed={tool === id}
              tooltipSide="top"
              onClick={() => setTool(id)}
            />
          ))}
          <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />
          <span aria-live="polite" className="px-2 text-sm tabular-nums text-text">
            <span aria-hidden>
              {pages.index + 1} / {pages.order.length}
            </span>
            <span className="sr-only">{position}</span>
          </span>
          <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />
          {saveProblem && (
            <>
              <SaveStatus
                phase={phase}
                state={saveState}
                localCopyWorks={localCopyWorks}
                {...(runtime
                  ? { onRetry: runtime.retrySave, onResolve: runtime.showConflict }
                  : {})}
              />
              <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />
            </>
          )}
          <Button variant="secondary" icon={<Icons.X />} onClick={() => setTeaching(false)}>
            Stop teaching
          </Button>
        </div>
      </div>
    </>
  );
}
