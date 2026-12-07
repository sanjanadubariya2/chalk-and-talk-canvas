/**
 * @cat/teaching-tools — public entry point. Import only from here.
 *
 * Current scope: pure, DOM-free engines (calculators, geometry instruments,
 * number line, timers) and headless keyboard/pointer controllers, plus the
 * `teaching-tools/solid` canvas plugin (A4-T7, ADR-022 Type 1) and the
 * `teaching-tools/model-3d` plugin (A4-T4, ADR-022 Type 2; Three.js loads on first use).
 * UI widgets arrive with A1-T2 (@cat/ui).
 */
export * from './calculator';
export * from './catalogue';
export * from './geometry';
export * from './insert-formats';
export * from './interaction/instrument-pose';
export * from './model-3d';
export * from './number-line/number-line';
export * from './solids';
export * from './timer/timer';
export {
  formatNumber,
  roundSignificant,
  roundTo,
  DEFAULT_SIGNIFICANT_DIGITS,
} from './shared/number-format';
export type { Result } from './shared/result';
// Types only. The generic implementations stay package-private (ADR-012). These
// type exports switch to the @cat/canvas-engine types when A2-T3 is approved.
export type { Line } from './transitional/engine-geometry';
export type { Vec2 } from './transitional/vec2';
