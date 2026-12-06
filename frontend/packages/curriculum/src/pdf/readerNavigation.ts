/**
 * Document navigation state for the PDF reader: current page, zoom and fit modes.
 * A pure reducer, so the UI can keep it in a Zustand store or `useReducer`.
 */

export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
export const MIN_ZOOM = ZOOM_STEPS[0];
export const MAX_ZOOM = Math.max(...ZOOM_STEPS);

export type ZoomMode = 'custom' | 'fit-width' | 'fit-page';

export interface ReaderState {
  pageCount: number;
  /** 1-based. */
  page: number;
  zoomMode: ZoomMode;
  /** The effective scale, in CSS pixels per PDF point. */
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

export type ReaderAction =
  | { type: 'goto'; page: number }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'first' }
  | { type: 'last' }
  | { type: 'zoom-in' }
  | { type: 'zoom-out' }
  | { type: 'set-scale'; scale: number }
  | { type: 'fit-width'; page: Size; viewport: Size }
  | { type: 'fit-page'; page: Size; viewport: Size }
  /** Recomputes a fit mode after the viewport or page size changes. */
  | { type: 'resize'; page: Size; viewport: Size };

export function createReaderState(pageCount: number, initialPage = 1): ReaderState {
  if (!Number.isInteger(pageCount) || pageCount < 1)
    throw new RangeError('pageCount must be a positive integer');
  return { pageCount, page: clampPage(initialPage, pageCount), zoomMode: 'custom', scale: 1 };
}

export function clampPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(pageCount, Math.max(1, Math.trunc(page)));
}

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/** The scale that fits a page into a viewport, with `padding` CSS pixels on each side. */
export function fitScale(
  mode: 'fit-width' | 'fit-page',
  page: Size,
  viewport: Size,
  padding = 16,
): number {
  if (!(page.width > 0 && page.height > 0)) return 1;
  const w = Math.max(1, viewport.width - padding * 2);
  const h = Math.max(1, viewport.height - padding * 2);
  const s = mode === 'fit-width' ? w / page.width : Math.min(w / page.width, h / page.height);
  return clampScale(s);
}

function nextStep(scale: number, direction: 1 | -1): number {
  const eps = 1e-9;
  if (direction === 1) return ZOOM_STEPS.find((s) => s > scale + eps) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < scale - eps) ?? MIN_ZOOM;
}

export function readerReducer(state: ReaderState, action: ReaderAction): ReaderState {
  switch (action.type) {
    case 'goto':
      return { ...state, page: clampPage(action.page, state.pageCount) };
    case 'next':
      return { ...state, page: clampPage(state.page + 1, state.pageCount) };
    case 'previous':
      return { ...state, page: clampPage(state.page - 1, state.pageCount) };
    case 'first':
      return { ...state, page: 1 };
    case 'last':
      return { ...state, page: state.pageCount };
    case 'zoom-in':
      return { ...state, zoomMode: 'custom', scale: nextStep(state.scale, 1) };
    case 'zoom-out':
      return { ...state, zoomMode: 'custom', scale: nextStep(state.scale, -1) };
    case 'set-scale':
      return { ...state, zoomMode: 'custom', scale: clampScale(action.scale) };
    case 'fit-width':
    case 'fit-page':
      return {
        ...state,
        zoomMode: action.type,
        scale: fitScale(action.type, action.page, action.viewport),
      };
    case 'resize':
      return state.zoomMode === 'custom'
        ? state
        : { ...state, scale: fitScale(state.zoomMode, action.page, action.viewport) };
  }
}

export function canGoNext(state: ReaderState): boolean {
  return state.page < state.pageCount;
}

export function canGoPrevious(state: ReaderState): boolean {
  return state.page > 1;
}
