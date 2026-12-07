import type { VisibilityPlan } from '@cat/canvas-engine';
import {
  Button,
  CANVAS_SURFACES,
  cn,
  getCanvasSurface,
  mapInkToSurface,
  surfaceForBackground,
  type CanvasSurfaceId,
} from '@cat/ui';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { useBoardRuntime, type BoardRuntime } from '../board-runtime';

/** Page patterns (canvas-document-schema §3), in the order the panel offers them. */
const PATTERNS = [
  { id: 'none', label: 'Plain' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'lines', label: 'Lines' },
  { id: 'music-staff', label: 'Music staff' },
] as const;
type PatternId = (typeof PATTERNS)[number]['id'];

interface PageLook {
  surface: CanvasSurfaceId | null;
  pattern: PatternId;
}

const noSub = () => () => undefined;

/** The current page's surface and pattern, kept in step with the document (undo included). */
function usePageLook(runtime: BoardRuntime | null): PageLook | null {
  const key = useSyncExternalStore(
    runtime ? (cb) => runtime.engine.store.subscribe(cb) : noSub,
    () => {
      if (!runtime) return null;
      const page = runtime.engine.doc.pages[runtime.currentPageId()];
      return page ? `${page.background.color}|${page.background.pattern}` : null;
    },
  );
  if (key === null) return null;
  const [color = '', pattern = 'none'] = key.split('|');
  return { surface: surfaceForBackground(color)?.id ?? null, pattern: pattern as PatternId };
}

type Visibility =
  | { kind: 'idle' }
  | { kind: 'offer'; plan: VisibilityPlan }
  | { kind: 'previewing'; plan: VisibilityPlan; end: () => void }
  | { kind: 'done'; count: number }
  | { kind: 'stale' };

/**
 * Page background (A1-T11, ADR-017, ADR-018): Paper, Graphite or Chalkboard and a pattern for the
 * page on screen. Changing the background never recolours content. When content would be hard
 * to see (below 3:1) on the new surface, the panel offers Improve visibility: a preview of the
 * proposed colours, then Apply (one undo step) or Cancel.
 */
export function BackgroundPanel() {
  const { runtime } = useBoardRuntime();
  const look = usePageLook(runtime);
  const [visibility, setVisibility] = useState<Visibility>({ kind: 'idle' });
  const surfaceGroup = useId();
  const patternGroup = useId();
  // A preview lasts while its state does: moving on, or closing the window, ends it, so nothing
  // is left drawn that the board does not hold.
  useEffect(() => (visibility.kind === 'previewing' ? visibility.end : undefined), [visibility]);

  if (!runtime || !look) {
    return (
      <p className="text-sm text-text-muted">
        Not available yet. Backgrounds can be changed once the board has opened.
      </p>
    );
  }
  const engine = runtime.engine;
  const pageId = runtime.currentPageId();

  const setLook = (next: PageLook) => {
    const surface = getCanvasSurface(next.surface ?? 'paper');
    engine.commands.setPageBackground(pageId, {
      color: surface.background,
      pattern: next.pattern,
      ...(next.pattern === 'none' ? {} : { patternColor: surface.pattern }),
    });
    const plan = engine.planVisibility(pageId, surface.id, (hex, target) =>
      mapInkToSurface(hex, target as CanvasSurfaceId),
    );
    setVisibility(plan.changes.length > 0 ? { kind: 'offer', plan } : { kind: 'idle' });
  };

  const preview = (plan: VisibilityPlan) => {
    setVisibility({ kind: 'previewing', plan, end: runtime.previewVisibility(plan) });
  };

  const apply = (plan: VisibilityPlan) => {
    try {
      const ids = engine.commands.applyVisibility(plan);
      setVisibility({ kind: 'done', count: ids.length });
    } catch {
      // The content changed after the plan was made: never apply an out-of-date plan.
      setVisibility({ kind: 'stale' });
    }
  };

  const radio = (
    name: string,
    checked: boolean,
    label: string,
    onChange: () => void,
    swatch?: string,
  ) => (
    <label
      key={label}
      className={cn(
        'flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 text-sm',
        'has-checked:border-primary has-checked:bg-primary-subtle has-focus-visible:outline-2 has-focus-visible:outline-focus',
        'pointer-coarse:min-h-11',
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {swatch && (
        <span
          aria-hidden
          className="size-5 shrink-0 rounded-full border border-border-strong"
          style={{ backgroundColor: swatch }}
        />
      )}
      {label}
    </label>
  );

  const count = (n: number) => (n === 1 ? '1 item' : `${n} items`);

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Background for this page</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {CANVAS_SURFACES.map((s) =>
            radio(
              surfaceGroup,
              look.surface === s.id,
              s.label,
              () => setLook({ surface: s.id, pattern: look.pattern }),
              s.background,
            ),
          )}
        </div>
        {look.surface === null && (
          <p className="text-xs text-text-muted">This page has a custom colour.</p>
        )}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Pattern</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {PATTERNS.map((p) =>
            radio(patternGroup, look.pattern === p.id, p.label, () =>
              setLook({ surface: look.surface ?? 'paper', pattern: p.id }),
            ),
          )}
        </div>
      </fieldset>
      <p className="text-xs text-text-muted">
        Changing the background never changes the colour of what is already on the page. Undo brings
        the old background back.
      </p>

      {visibility.kind === 'offer' && (
        <div
          role="status"
          className="grid gap-2 rounded-md border border-warning bg-warning-subtle p-3"
        >
          <p className="text-sm">
            {count(visibility.plan.changes.length)} may be hard to see on this background.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => preview(visibility.plan)}>
              Improve visibility
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setVisibility({ kind: 'idle' })}>
              Keep colours
            </Button>
          </div>
        </div>
      )}
      {visibility.kind === 'previewing' && (
        <div
          role="status"
          className="grid gap-2 rounded-md border border-primary bg-primary-subtle p-3"
        >
          <p className="text-sm">
            Previewing clearer colours for {count(visibility.plan.changes.length)}. Nothing has
            changed yet.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => apply(visibility.plan)}>
              Apply new colours
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setVisibility({ kind: 'offer', plan: visibility.plan })}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {visibility.kind === 'done' && (
        <p role="status" className="text-sm">
          Recoloured {count(visibility.count)}. Undo puts the old colours back.
        </p>
      )}
      {visibility.kind === 'stale' && (
        <p role="alert" className="text-sm">
          The page changed while the preview was showing, so nothing was recoloured. Choose the
          background again to check.
        </p>
      )}
    </div>
  );
}
