/**
 * Pure state of the spotlight and the screen shade (A4-T9, CR-A4-7). Positions are fractions of
 * the board viewport, so a resize keeps them where they were. Nothing is persisted.
 */

export interface SpotState {
  /** Centre, 0..1 of the viewport width and height. */
  readonly cx: number;
  readonly cy: number;
  /** Radius as a fraction of the viewport's shorter side. */
  readonly r: number;
}

export const SPOT_LIMITS = {
  minR: 0.05,
  maxR: 0.6,
  /** Arrow-key step, fraction of the viewport; Shift multiplies by 4. */
  step: 0.025,
  /** `+` and `−` scale the radius by this. */
  grow: 1.2,
} as const;

export const INITIAL_SPOT: SpotState = { cx: 0.5, cy: 0.5, r: 0.2 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function clampSpot(s: SpotState): SpotState {
  return {
    cx: clamp(s.cx, 0, 1),
    cy: clamp(s.cy, 0, 1),
    r: clamp(s.r, SPOT_LIMITS.minR, SPOT_LIMITS.maxR),
  };
}

/** Keyboard: arrows move, `+`/`=` and `−`/`-` resize, Home centres. Null for other keys. */
export function spotKey(s: SpotState, key: string, shift: boolean): SpotState | null {
  const d = SPOT_LIMITS.step * (shift ? 4 : 1);
  switch (key) {
    case 'ArrowLeft':
      return clampSpot({ ...s, cx: s.cx - d });
    case 'ArrowRight':
      return clampSpot({ ...s, cx: s.cx + d });
    case 'ArrowUp':
      return clampSpot({ ...s, cy: s.cy - d });
    case 'ArrowDown':
      return clampSpot({ ...s, cy: s.cy + d });
    case '+':
    case '=':
      return clampSpot({ ...s, r: s.r * SPOT_LIMITS.grow });
    case '-':
    case '_':
    case '−':
      return clampSpot({ ...s, r: s.r / SPOT_LIMITS.grow });
    case 'Home':
      return { ...INITIAL_SPOT, r: s.r };
    default:
      return null;
  }
}

/** The spot in CSS pixels for a `width` × `height` viewport. */
export function spotPixels(
  s: SpotState,
  width: number,
  height: number,
): { x: number; y: number; r: number } {
  return { x: s.cx * width, y: s.cy * height, r: s.r * Math.min(width, height) };
}

/** "Spotlight 30% across, 40% down, medium". */
export function describeSpot(s: SpotState): string {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const size = s.r < 0.12 ? 'small' : s.r < 0.3 ? 'medium' : 'large';
  return `Spotlight ${pct(s.cx)} across, ${pct(s.cy)} down, ${size}`;
}

// ---------------------------------------------------------------------------------------------
// Screen shade
// ---------------------------------------------------------------------------------------------

/** Where the shade is pulled from: the revealed part grows from this side. */
export type ShadeFrom = 'top' | 'left';

export interface ShadeState {
  readonly from: ShadeFrom;
  /** Revealed fraction, 0 (all covered) .. 1 (all revealed). */
  readonly revealed: number;
}

export const SHADE_LIMITS = {
  /** Arrow-key step; Shift multiplies by 4. */
  step: 0.05,
} as const;

export const INITIAL_SHADE: ShadeState = { from: 'top', revealed: 0 };

/**
 * Keyboard. For a shade from the top, ↓ reveals more and ↑ covers more; from the left, → and ←.
 * Home covers everything, End reveals everything. Null for other keys.
 */
export function shadeKey(s: ShadeState, key: string, shift: boolean): ShadeState | null {
  const d = SHADE_LIMITS.step * (shift ? 4 : 1);
  const more = s.from === 'top' ? 'ArrowDown' : 'ArrowRight';
  const less = s.from === 'top' ? 'ArrowUp' : 'ArrowLeft';
  if (key === more) return { ...s, revealed: clamp(s.revealed + d, 0, 1) };
  if (key === less) return { ...s, revealed: clamp(s.revealed - d, 0, 1) };
  if (key === 'Home') return { ...s, revealed: 0 };
  if (key === 'End') return { ...s, revealed: 1 };
  return null;
}

/** The revealed fraction for a pointer at (x, y) in a `width` × `height` viewport. */
export function shadeAt(s: ShadeState, x: number, y: number, width: number, height: number) {
  const v = s.from === 'top' ? y / Math.max(1, height) : x / Math.max(1, width);
  return { ...s, revealed: clamp(v, 0, 1) };
}

/** "Screen shade: 30% revealed from the top". */
export function describeShade(s: ShadeState): string {
  if (s.revealed <= 0) return 'Screen shade: board covered';
  if (s.revealed >= 1) return 'Screen shade: board fully revealed';
  return `Screen shade: ${Math.round(s.revealed * 100)}% revealed from the ${s.from}`;
}
