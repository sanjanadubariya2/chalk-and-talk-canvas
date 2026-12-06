import type { PageBackground } from './types';

/** The first page of a new board: Paper, plain white, no pattern (CR-A3-5). */
export const DEFAULT_PAGE_BACKGROUND: Readonly<PageBackground> = Object.freeze({
  color: '#FFFFFF',
  pattern: 'none',
});

/** World units per centimetre: 1 world unit = 1 CSS px = 1/96 in (measured lines, CR-A1-5d). */
export const WORLD_UNITS_PER_CM = 96 / 2.54;
