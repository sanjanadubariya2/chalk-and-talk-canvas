import { resolveActivePage, type CanvasDocument, type EngineCore } from '@cat/canvas-engine';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';
import { create } from 'zustand';

/**
 * The page on screen lives in the URL, `?page=<id>` (system-architecture §4.3, URL state), so a
 * reload or a shared link opens the same page. The pages themselves live in the engine's
 * document. The parameter may name a page that no longer exists (undo of "Add page", a deleted
 * page, a stale link): the board then shows the last page the teacher was on that still exists
 * (`usePageTrail`), and only without one the engine's `resolveActivePage` (the first page).
 */
export const PAGE_PARAM = 'page';

/** How many pages left behind are remembered. */
const TRAIL_LENGTH = 20;

interface PageTrailState {
  /** Pages the teacher moved away from, most recent last. UI state only (CLAUDE.md §4). */
  trail: readonly string[];
  leave: (pageId: string) => void;
}

/**
 * The pages the teacher was on, so that when the page on screen disappears (undo of "Add page",
 * "Duplicate", or a delete) the board goes back to where they were rather than to page 1. Page
 * ids are unique across boards, so entries from another board never match and need no reset.
 */
export const usePageTrail = create<PageTrailState>()((set) => ({
  trail: [],
  leave: (pageId) =>
    set((s) => ({
      trail: [...s.trail.filter((p) => p !== pageId), pageId].slice(-TRAIL_LENGTH),
    })),
}));

/** Test seam. */
export function resetPageTrail(): void {
  usePageTrail.setState({ trail: [] });
}

/**
 * The page on screen: the one the URL names while it exists, else the most recent page left that
 * still exists, else the engine's `resolveActivePage` (the first page).
 */
export function resolvePageOnScreen(
  doc: CanvasDocument,
  chosen: string | null,
  trail: readonly string[],
): string {
  if (chosen !== null && doc.pages[chosen]) return chosen;
  const back = trail.findLast((pageId) => doc.pages[pageId] !== undefined);
  return back ?? resolveActivePage(doc, null);
}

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
  const [chosen, show] = useChosenPage();
  const trail = usePageTrail((s) => s.trail);
  const leave = usePageTrail((s) => s.leave);
  if (!doc) return null;
  const order = doc.pageOrder;
  const current = resolvePageOnScreen(doc, chosen, trail);
  return {
    order,
    current,
    index: order.indexOf(current),
    label: (pageId) => {
      const title = doc.pages[pageId]?.title.trim();
      return title ? title : `Page ${String(order.indexOf(pageId) + 1)}`;
    },
    choose: (pageId) => {
      if (pageId === current) return;
      leave(current);
      show(pageId);
    },
  };
}

/**
 * `[` and `]` move to the previous and next page. With `clicker`, so do Page Up and Page Down,
 * which presentation clickers send (Teach mode). Keys that belong to what has focus are left
 * alone (`handlesOwnKeys`).
 */
export function usePageKeys(pages: PagesView | null, { clicker = false } = {}): void {
  const order = pages?.order;
  const index = pages?.index ?? 0;
  const choose = pages?.choose;
  useEffect(() => {
    if (!order || !choose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const step =
        e.key === '[' || (clicker && e.key === 'PageUp')
          ? -1
          : e.key === ']' || (clicker && e.key === 'PageDown')
            ? 1
            : 0;
      if (step === 0) return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (handlesOwnKeys(e.target)) return;
      const next = order[index + step];
      if (next === undefined) return;
      e.preventDefault();
      choose(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, index, choose, clicker]);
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
