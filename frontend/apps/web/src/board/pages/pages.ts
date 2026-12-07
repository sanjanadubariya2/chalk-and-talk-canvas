import { resolveActivePage, type EngineCore } from '@cat/canvas-engine';
import { useCallback, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';

/**
 * The page on screen lives in the URL, `?page=<id>` (system-architecture §4.3, URL state), so a
 * reload or a shared link opens the same page. The pages themselves live in the engine's
 * document. The parameter may name a page that no longer exists (undo of "Add page", a deleted
 * page, a stale link): the engine's `resolveActivePage` then falls back to the first page.
 */
export const PAGE_PARAM = 'page';

/** The page named in the URL, and a function that shows another one. */
export function useChosenPage(): readonly [string | null, (pageId: string) => void] {
  const [params, setParams] = useSearchParams();
  const choose = useCallback(
    (pageId: string) =>
      // Replace, not push: Back leaves the board rather than stepping through its pages.
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(PAGE_PARAM, pageId);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [params.get(PAGE_PARAM), choose] as const;
}

export interface PagesView {
  readonly order: readonly string[];
  /** The page on screen. */
  readonly current: string;
  /** 0-based position of `current` in `order`. */
  readonly index: number;
  /** A page's title, or "Page n". */
  label(pageId: string): string;
  /** Shows another page. */
  choose(pageId: string): void;
}

const noSub = () => () => undefined;

/** The board's pages and the one on screen, kept in step with the document (undo included). */
export function usePages(engine: EngineCore | null): PagesView | null {
  const doc = useSyncExternalStore(
    engine ? (cb) => engine.store.subscribe(cb) : noSub,
    () => engine?.doc ?? null,
  );
  const [chosen, choose] = useChosenPage();
  if (!doc) return null;
  const order = doc.pageOrder;
  const current = resolveActivePage(doc, chosen);
  return {
    order,
    current,
    index: order.indexOf(current),
    label: (pageId) => {
      const title = doc.pages[pageId]?.title.trim();
      return title ? title : `Page ${String(order.indexOf(pageId) + 1)}`;
    },
    choose,
  };
}

/**
 * True when a key belongs to what has focus: a field the teacher is typing in, a menu or list
 * (type-ahead), or a dialog. Board shortcuts such as `[` and `]` leave those keys alone.
 */
export function handlesOwnKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return (
    target.closest(
      'input, textarea, select, [role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]',
    ) !== null
  );
}
