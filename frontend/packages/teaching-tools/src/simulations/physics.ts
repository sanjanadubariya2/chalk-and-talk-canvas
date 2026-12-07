/**
 * Physics for the Type 3 simulations (ADR-022, A4-T8): a simple pendulum and a projectile.
 * Pure functions, SI units (m, s, rad, m/s²), no DOM. Equations and the numerical method are in
 * docs/modules/teaching-tools/simulations.md.
 */

/** Surface gravity, m/s². */
export const GRAVITY = {
  earth: 9.81,
  moon: 1.62,
  mars: 3.71,
  jupiter: 24.79,
} as const;
export type GravityPreset = keyof typeof GRAVITY;

export const PENDULUM_LIMITS = {
  minLength: 0.1,
  maxLength: 20,
  /** Degrees. Above this the motion is not a swing a class can follow. */
  maxAmplitudeDeg: 80,
  minGravity: 0.5,
  maxGravity: 30,
} as const;

export interface PendulumParams {
  /** Length, m. */
  readonly length: number;
  /** Starting angle from vertical, degrees; released from rest. */
  readonly amplitudeDeg: number;
  /** m/s². */
  readonly gravity: number;
}

export interface PendulumState {
  /** Time since release, s. */
  readonly t: number;
  /** Angle from vertical, rad. */
  readonly theta: number;
  /** Angular velocity, rad/s. */
  readonly omega: number;
}

export function pendulumStart(p: PendulumParams): PendulumState {
  return { t: 0, theta: (p.amplitudeDeg * Math.PI) / 180, omega: 0 };
}

/** θ'' = −(g / L) sin θ, one classical Runge–Kutta (RK4) step of `h` seconds. */
export function pendulumStep(s: PendulumState, p: PendulumParams, h: number): PendulumState {
  const k = p.gravity / p.length;
  const f = (theta: number) => -k * Math.sin(theta);
  const k1t = s.omega;
  const k1w = f(s.theta);
  const k2t = s.omega + (h / 2) * k1w;
  const k2w = f(s.theta + (h / 2) * k1t);
  const k3t = s.omega + (h / 2) * k2w;
  const k3w = f(s.theta + (h / 2) * k2t);
  const k4t = s.omega + h * k3w;
  const k4w = f(s.theta + h * k3t);
  return {
    t: s.t + h,
    theta: s.theta + (h / 6) * (k1t + 2 * k2t + 2 * k3t + k4t),
    omega: s.omega + (h / 6) * (k1w + 2 * k2w + 2 * k3w + k4w),
  };
}

/** Fixed integration step, s. Small enough for 1e-6 relative accuracy in the period. */
export const PENDULUM_STEP = 1 / 1000;

/**
 * Advances by `dt` seconds in fixed RK4 steps of `PENDULUM_STEP`, so the motion does not depend
 * on the frame rate. At most `maxSteps` steps per call (a stalled tab does not freeze on return).
 */
export function pendulumAdvance(
  s: PendulumState,
  p: PendulumParams,
  dt: number,
  maxSteps = 10_000,
): PendulumState {
  let state = s;
  const target = s.t + Math.max(0, dt);
  for (let n = 0; n < maxSteps && state.t < target - 1e-12; n++) {
    state = pendulumStep(state, p, Math.min(PENDULUM_STEP, target - state.t));
  }
  return state;
}

/** Small-angle period 2π√(L/g), s. */
export function smallAnglePeriod(p: Pick<PendulumParams, 'length' | 'gravity'>): number {
  return 2 * Math.PI * Math.sqrt(p.length / p.gravity);
}

/**
 * The period measured from the simulation: the time between the first two passes through the
 * lowest point in the same direction, located by linear interpolation between steps. This is what
 * a class would time with a stopwatch.
 */
export function measuredPeriod(p: PendulumParams): number {
  let s = pendulumStart(p);
  const crossings: number[] = [];
  const limit = 20 * smallAnglePeriod(p);
  while (crossings.length < 3 && s.t < limit) {
    const next = pendulumStep(s, p, PENDULUM_STEP);
    if (s.theta > 0 !== next.theta > 0 || next.theta === 0) {
      const f = s.theta / (s.theta - next.theta);
      crossings.push(s.t + f * (next.t - s.t));
    }
    s = next;
  }
  const [a, , c] = crossings;
  return a !== undefined && c !== undefined ? c - a : Number.NaN;
}

/**
 * The exact period for amplitude θ₀: T = 4√(L/g)·K(sin(θ₀/2)), with the complete elliptic integral
 * K evaluated by the arithmetic–geometric mean (quadratic convergence). The reference the
 * simulation is checked against.
 */
export function exactPeriod(p: PendulumParams): number {
  const k = Math.sin((p.amplitudeDeg * Math.PI) / 360);
  let a = 1;
  let b = Math.sqrt(1 - k * k);
  for (let i = 0; i < 30 && Math.abs(a - b) > 1e-15; i++) {
    [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  }
  const K = Math.PI / (2 * a);
  return 4 * Math.sqrt(p.length / p.gravity) * K;
}

export const PROJECTILE_LIMITS = {
  maxSpeed: 200,
  minAngleDeg: 0,
  maxAngleDeg: 90,
  maxHeight: 500,
  minGravity: 0.5,
  maxGravity: 30,
} as const;

export interface ProjectileParams {
  /** Launch speed, m/s. */
  readonly speed: number;
  /** Launch angle above horizontal, degrees. */
  readonly angleDeg: number;
  /** Launch height above the ground, m. */
  readonly height: number;
  readonly gravity: number;
}

export interface ProjectileResults {
  /** Time until it lands, s. */
  readonly flightTime: number;
  /** Horizontal distance at landing, m. */
  readonly range: number;
  /** Highest point above the ground, m. */
  readonly maxHeight: number;
  /** Time of the highest point, s. */
  readonly timeOfMaxHeight: number;
}

/** Closed-form results, no air resistance. */
export function projectileResults(p: ProjectileParams): ProjectileResults {
  const a = (p.angleDeg * Math.PI) / 180;
  const vx = p.speed * Math.cos(a);
  const vy = p.speed * Math.sin(a);
  const g = p.gravity;
  // Landing: h + vy t − g t²/2 = 0, the positive root, written to avoid cancellation.
  const disc = Math.sqrt(vy * vy + 2 * g * p.height);
  const flightTime = vy >= 0 ? (vy + disc) / g : (2 * p.height) / (disc - vy);
  const timeOfMaxHeight = Math.max(0, vy / g);
  return {
    flightTime,
    range: vx * flightTime,
    maxHeight: p.height + (vy * timeOfMaxHeight) / 2,
    timeOfMaxHeight,
  };
}

/** Position at time t (clamped to the flight), m. */
export function projectileAt(p: ProjectileParams, t: number): { x: number; y: number } {
  const { flightTime } = projectileResults(p);
  const tt = Math.min(Math.max(0, t), flightTime);
  const a = (p.angleDeg * Math.PI) / 180;
  return {
    x: p.speed * Math.cos(a) * tt,
    y: Math.max(0, p.height + p.speed * Math.sin(a) * tt - (p.gravity * tt * tt) / 2),
  };
}

/** The whole path as `samples + 1` points from launch to landing. */
export function projectilePath(p: ProjectileParams, samples = 100): { x: number; y: number }[] {
  const { flightTime } = projectileResults(p);
  const n = Math.max(2, Math.min(1000, Math.round(samples)));
  return Array.from({ length: n + 1 }, (_, i) => projectileAt(p, (i / n) * flightTime));
}
