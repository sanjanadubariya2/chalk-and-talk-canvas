import type { EngineCore } from '@cat/canvas-engine';
import { Field, Input } from '@cat/ui';
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useBoardRuntime, useCanvasTool, type BoardRuntime } from '../board-runtime';
import { usePages } from '../pages/pages';
import { MAX_RESULTS, findOnBoard, type FindResult } from './find-on-board';

const HINT =
  'Searches the typed text on every page: text boxes, sticky notes and labels. Handwriting isn’t searched.';

/** The "Find on board" window (A1-T14). */
export function FindPanel() {
  const { runtime } = useBoardRuntime();
  if (!runtime) {
    return (
      <p className="text-sm text-text-muted">
        Not available yet. Find on board works once the board has opened.
      </p>
    );
  }
  return <FindForm runtime={runtime} engine={runtime.engine} />;
}

function useDocument(engine: EngineCore) {
  return useSyncExternalStore(
    (cb) => engine.store.subscribe(cb),
    () => engine.doc,
  );
}

function summary(results: readonly FindResult[], query: string): string {
  if (results.length === 0) return `Nothing on this board matches “${query.trim()}”.`;
  const pages = new Set(results.map((r) => r.pageId)).size;
  const items = results.length === 1 ? '1 result' : `${String(results.length)} results`;
  const more = results.length >= MAX_RESULTS ? ' (the first ones)' : '';
  return `${items}${more} on ${pages === 1 ? '1 page' : `${String(pages)} pages`}.`;
}

function FindForm({ runtime, engine }: { runtime: BoardRuntime; engine: EngineCore }) {
  const doc = useDocument(engine);
  const pages = usePages(engine);
  const setTool = useCanvasTool((s) => s.setTool);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const results = useMemo(() => findOnBoard(doc, deferred), [doc, deferred]);
  const searching = deferred.trim() !== '';
  const input = useRef<HTMLInputElement>(null);

  // The window focuses itself when it opens (after this mounts); then the search field takes it.
  useEffect(() => {
    const timer = window.setTimeout(() => input.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const show = (result: FindResult) => {
    // Select, so the found item is outlined on the board.
    setTool('select');
    pages?.choose(result.pageId);
    runtime.reveal(result.elementId);
  };

  return (
    <div className="grid gap-3">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const first = results[0];
          if (first) show(first);
        }}
      >
        <Field label="Find on board" hint={HINT}>
          {(p) => (
            <Input
              {...p}
              type="search"
              value={query}
              ref={input}
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </Field>
      </form>
      <p role="status" className="text-sm text-text-muted">
        {searching ? summary(results, deferred) : ''}
      </p>
      {results.length > 0 && (
        <ul aria-label="Results" className="grid max-h-80 gap-1 overflow-y-auto">
          {results.map((r) => (
            <li key={r.elementId}>
              <button
                type="button"
                className="grid w-full gap-0.5 rounded-md px-2 py-1.5 text-start hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus pointer-coarse:min-h-11"
                onClick={() => show(r)}
              >
                <span className="truncate text-sm text-text">{r.line}</span>
                <span className="text-xs text-text-muted">{pages?.label(r.pageId)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
