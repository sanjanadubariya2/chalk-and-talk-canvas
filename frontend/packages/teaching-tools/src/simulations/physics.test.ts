import { describe, expect, it } from 'vitest';
import {
  GRAVITY,
  exactPeriod,
  measuredPeriod,
  pendulumAdvance,
  pendulumStart,
  projectileAt,
  projectilePath,
  projectileResults,
  smallAnglePeriod,
  type ProjectileParams,
} from './physics';

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);

describe('pendulum (A4-T8 acceptance)', () => {
  it('period within 1 % of 2π√(L/g) for amplitudes up to 5°', () => {
    for (const length of [0.25, 1, 2.5, 10])
      for (const gravity of Object.values(GRAVITY))
        for (const amplitudeDeg of [1, 3, 5]) {
          const p = { length, gravity, amplitudeDeg };
          expect(rel(measuredPeriod(p), smallAnglePeriod(p))).toBeLessThan(0.01);
        }
  });

  it('period within 0.5 % of the exact (elliptic-integral) period up to 60°', () => {
    for (const amplitudeDeg of [10, 20, 30, 45, 60]) {
      const p = { length: 1, gravity: GRAVITY.earth, amplitudeDeg };
      expect(rel(measuredPeriod(p), exactPeriod(p))).toBeLessThan(0.005);
      // In fact RK4 with 1 ms steps is far closer than required.
      expect(rel(measuredPeriod(p), exactPeriod(p))).toBeLessThan(1e-4);
    }
  });

  it('the exact period agrees with the known series and grows with amplitude', () => {
    const p = { length: 1, gravity: 9.81, amplitudeDeg: 60 };
    // T/T0 = 1 + θ²/16 + 11θ⁴/3072 + …, about 1.0732 at 60°.
    expect(exactPeriod(p) / smallAnglePeriod(p)).toBeCloseTo(1.0732, 3);
    expect(exactPeriod({ ...p, amplitudeDeg: 30 })).toBeLessThan(exactPeriod(p));
  });

  it('conserves energy over many swings', () => {
    const p = { length: 1, gravity: 9.81, amplitudeDeg: 40 };
    const energy = (s: { theta: number; omega: number }) =>
      0.5 * p.length * p.length * s.omega * s.omega +
      p.gravity * p.length * (1 - Math.cos(s.theta));
    const s0 = pendulumStart(p);
    const s1 = pendulumAdvance(s0, p, 30, 40_000);
    expect(s1.t).toBeCloseTo(30, 9);
    expect(rel(energy(s1), energy(s0))).toBeLessThan(1e-6);
  });

  it('takes at most maxSteps steps per call, so a tab waking from sleep does not freeze', () => {
    const p = { length: 1, gravity: 9.81, amplitudeDeg: 10 };
    expect(pendulumAdvance(pendulumStart(p), p, 3600).t).toBeCloseTo(10, 9);
  });

  it('advancing is independent of how time is split into frames', () => {
    const p = { length: 1.5, gravity: 9.81, amplitudeDeg: 25 };
    const once = pendulumAdvance(pendulumStart(p), p, 2);
    let many = pendulumStart(p);
    for (let i = 0; i < 120; i++) many = pendulumAdvance(many, p, 2 / 120);
    expect(many.theta).toBeCloseTo(once.theta, 9);
  });

  it('bounds the work per call', () => {
    const p = { length: 1, gravity: 9.81, amplitudeDeg: 10 };
    const s = pendulumAdvance(pendulumStart(p), p, 1e9, 100);
    expect(s.t).toBeCloseTo(0.1, 9);
  });
});

describe('projectile (A4-T8 acceptance: analytic to 1e-6)', () => {
  const cases: ProjectileParams[] = [
    { speed: 20, angleDeg: 45, height: 0, gravity: 9.81 },
    { speed: 15, angleDeg: 30, height: 10, gravity: 9.81 },
    { speed: 5, angleDeg: 0, height: 20, gravity: 9.81 },
    { speed: 30, angleDeg: 90, height: 0, gravity: 1.62 },
    { speed: 12.5, angleDeg: 60, height: 2, gravity: 24.79 },
  ];

  it('matches the textbook formulas', () => {
    // From level ground: T = 2v sin a / g, R = v² sin 2a / g, H = v² sin² a / 2g.
    const v = 20;
    const g = 9.81;
    const { flightTime, range, maxHeight } = projectileResults({
      speed: v,
      angleDeg: 45,
      height: 0,
      gravity: g,
    });
    const a = Math.PI / 4;
    expect(rel(flightTime, (2 * v * Math.sin(a)) / g)).toBeLessThan(1e-12);
    expect(rel(range, (v * v * Math.sin(2 * a)) / g)).toBeLessThan(1e-12);
    expect(rel(maxHeight, (v * v * Math.sin(a) ** 2) / (2 * g))).toBeLessThan(1e-12);
  });

  it('lands at height 0 at the flight time, at the range, for every case', () => {
    for (const p of cases) {
      const r = projectileResults(p);
      const a = (p.angleDeg * Math.PI) / 180;
      const y =
        p.height + p.speed * Math.sin(a) * r.flightTime - (p.gravity * r.flightTime ** 2) / 2;
      expect(Math.abs(y)).toBeLessThan(1e-6 * Math.max(1, r.maxHeight));
      expect(Math.abs(projectileAt(p, r.flightTime).x - r.range)).toBeLessThanOrEqual(
        1e-6 * Math.max(1, r.range),
      );
      expect(r.maxHeight).toBeGreaterThanOrEqual(p.height);
    }
  });

  it('the path starts at the launch point, ends on the ground and peaks at maxHeight', () => {
    for (const p of cases) {
      const path = projectilePath(p, 400);
      const r = projectileResults(p);
      expect(path[0]).toEqual({ x: 0, y: p.height });
      expect(path.at(-1)?.y).toBeCloseTo(0, 6);
      const top = Math.max(...path.map((q) => q.y));
      expect(top).toBeLessThanOrEqual(r.maxHeight + 1e-9);
      expect(rel(top, r.maxHeight)).toBeLessThan(1e-3);
    }
  });
});
