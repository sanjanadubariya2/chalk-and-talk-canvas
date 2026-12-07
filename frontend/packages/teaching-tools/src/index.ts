/**
 * @cat/teaching-tools — public entry point. Import only from here.
 *
 * Current scope: pure, DOM-free engines (calculators, geometry instruments,
 * number line, timers) and headless keyboard/pointer controllers, the
 * `teaching-tools/solid` canvas plugin (A4-T7, ADR-022 Type 1), and the
 * calculator, timer and stopwatch widgets (A4-T6, A4-T1), built from @cat/ui and
 * offered to the shell as flagged slot contributions, and the pendulum and projectile
 * simulations (A4-T8, ADR-022 Type 3), and the dice, name picker and team points
 * classroom widgets and the screen recorder and document camera (A4-T9).
 */
export * from './calculator';
export * from './catalogue';
export * from './classroom';
export * from './geometry';
export * from './insert-formats';
export * from './interaction/instrument-pose';
export * from './media';
export * from './number-line/number-line';
export * from './simulations';
export * from './solids';
export * from './timer/timer';
export * from './widgets';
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
