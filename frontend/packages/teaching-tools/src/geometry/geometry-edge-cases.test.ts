import {
  degToRad,
  distanceToSegment,
  intersectLines,
  intersectSegments,
  lineThrough,
  normalizeDegrees,
  normalizeRadians,
  perpendicularFoot,
  polygonArea,
  polygonPerimeter,
  signedAngleDelta,
  TAU,
} from '../transitional/engine-geometry';
import { describe, expect, it } from 'vitest';
import { defined } from '../test-support/defined';
import { distance } from '../transitional/vec2';
import { formatNumber } from '../shared/number-format';
import { angleAtVertex, snapAngle } from './angles';
import { arcPoints, beginArc, updateArc } from './compass';
import {
  angleBisector,
  circumcircle,
  incircle,
  intersectCircles,
  intersectLineCircle,
  perpendicularBisector,
  regularPolygon,
} from './constructions';
import { countSpans, divideSegment, stepOff, transferSpan } from './divider';
import { protractorPointAt, protractorReading, protractorTicks } from './protractor';
import { CSS_PX_PER_CM, formatLength, projectOntoRuler, rulerTicks } from './ruler';
import {
  numberLineJump,
  numberLineTicks,
  snapValue,
  offsetToValue,
  valueToOffset,
} from '../number-line/number-line';
import {
  addCountdownTime,
  createCountdown,
  describeDuration,
  formatClock,
  lapSplits,
  lapStopwatch,
  pauseCountdown,
  setCountdownDuration,
  startCountdown,
  startStopwatch,
  initialStopwatch,
  countdownRemaining,
} from '../timer/timer';
import { dragPose, twoPointerPose } from '../interaction/instrument-pose';

const close = (a: number, b: number, tol = 1e-6): void =>
  expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);
const O = { x: 0, y: 0 };

describe('angles: normalisation and snapping', () => {
  it.each([
    [-Math.PI / 2, (3 * Math.PI) / 2],
    [TAU, 0],
    [5 * Math.PI, Math.PI],
    [-0, 0],
  ])('normalizeRadians(%d) = %d', (a, e) => close(normalizeRadians(a), e));

  it.each([
    [-90, 270],
    [720, 0],
    [361, 1],
  ])('normalizeDegrees(%d) = %d', (a, e) => close(normalizeDegrees(a), e));

  it('signedAngleDelta takes the short way and returns (−π, π]', () => {
    close(signedAngleDelta(degToRad(350), degToRad(10)), degToRad(20));
    close(signedAngleDelta(degToRad(10), degToRad(350)), degToRad(-20));
    close(signedAngleDelta(0, Math.PI), Math.PI);
  });

  it('snapAngle honours the threshold', () => {
    expect(snapAngle(44, 15, 2)).toBe(45);
    expect(snapAngle(40, 15, 2)).toBe(40);
    expect(snapAngle(40, 15)).toBe(45);
    expect(snapAngle(40, 0)).toBe(40);
  });

  it('angleAtVertex is null for zero-length rays and π for a straight angle', () => {
    expect(angleAtVertex(O, O, { x: 1, y: 0 })).toBeNull();
    close(defined(angleAtVertex({ x: -1, y: 0 }, O, { x: 1, y: 0 })), Math.PI);
  });
});

describe('ruler: projection and ticks', () => {
  const ruler = { origin: { x: 10, y: 10 }, angle: 0, length: 100 };

  it('reports signed offset and whether the point is alongside the ruler', () => {
    const below = projectOntoRuler(ruler, { x: 50, y: 15 });
    expect(below).toMatchObject({ distance: 40, offset: 5, withinLength: true });
    const before = projectOntoRuler(ruler, { x: 0, y: 10 });
    expect(before).toMatchObject({ distance: -10, clampedDistance: 0, withinLength: false });
  });

  it('cm ticks: mm minor, 5 mm mid, labelled cm majors without drift', () => {
    const ticks = rulerTicks({ unit: 'cm', length: 3 * CSS_PX_PER_CM, minSpacing: 1 });
    expect(ticks).toHaveLength(31);
    expect(ticks.filter((t) => t.level === 'major').map((t) => t.label)).toEqual([
      '0',
      '1',
      '2',
      '3',
    ]);
    expect(ticks.filter((t) => t.level === 'mid')).toHaveLength(3);
    close(defined(ticks[30]).distance, 3 * CSS_PX_PER_CM);
  });

  it('inch ticks use eighths', () => {
    const ticks = rulerTicks({ unit: 'in', length: 96, worldUnitsPerUnit: 96 });
    expect(ticks).toHaveLength(9);
  });

  it('drops tick levels that would be too dense at low zoom', () => {
    const ticks = rulerTicks({ unit: 'cm', length: 100, worldUnitsPerUnit: 20, minSpacing: 4 });
    expect(ticks.some((t) => t.level === 'minor')).toBe(false);
    expect(ticks.some((t) => t.level === 'mid')).toBe(true);
  });

  it.each([
    [0.5, 'cm', '5 mm'],
    [42, 'cm', '42 cm'],
    [250, 'cm', '2.5 m'],
    [150_000, 'cm', '1.5 km'],
    [6, 'in', '6 in'],
    [18, 'in', '1.5 ft'],
  ] as const)('formatLength(%d %s) = %s', (v, unit, e) => {
    expect(formatLength(v, unit)).toBe(e);
  });
});

describe('protractor: rotation and ticks', () => {
  it('readings follow the protractor rotation', () => {
    // Rotated 90° clockwise on screen: the baseline now points down.
    const p = { center: O, angle: Math.PI / 2, radius: 100, kind: 360 as const };
    close(defined(protractorReading(p, { x: 0, y: 10 })).outer, 0);
    close(defined(protractorReading(p, { x: 10, y: 0 })).outer, 90);
    expect(protractorReading(p, O)).toBeNull();
  });

  it('protractorPointAt inverts protractorReading', () => {
    const p = { center: { x: 3, y: 4 }, angle: 0.7, radius: 50, kind: 360 as const };
    for (const deg of [0, 17, 90, 179, 250, 359])
      close(defined(protractorReading(p, protractorPointAt(p, deg))).outer, deg, 1e-9);
  });

  it('tick counts and labels', () => {
    const t180 = protractorTicks(180);
    expect(t180).toHaveLength(181);
    expect(t180.filter((t) => t.level === 'major')).toHaveLength(19);
    expect(t180[30]).toMatchObject({ outerLabel: '30', innerLabel: '150' });
    expect(protractorTicks(360)).toHaveLength(360);
  });
});

describe('compass: arcs', () => {
  it('meets the sagitta tolerance between vertices', () => {
    const r = 200;
    const pts = arcPoints(O, r, 0, TAU, { tolerance: 0.25 });
    for (let i = 1; i < pts.length; i++) {
      const mid = {
        x: (defined(pts[i - 1]).x + defined(pts[i]).x) / 2,
        y: (defined(pts[i - 1]).y + defined(pts[i]).y) / 2,
      };
      expect(r - distance(mid, O)).toBeLessThanOrEqual(0.25 + 1e-9);
    }
    close(distance(defined(pts[0]), defined(pts[pts.length - 1])), 0);
  });

  it('respects maxPoints and degenerate input', () => {
    expect(arcPoints(O, 1e6, 0, TAU, { maxPoints: 100 })).toHaveLength(100);
    expect(arcPoints(O, 10, 1, 0)).toHaveLength(1);
  });

  it('sweeps in either direction and clamps at a full turn', () => {
    let arc = beginArc(O, { x: 10, y: 0 });
    for (let d = 0; d >= -540; d -= 30)
      arc = updateArc(arc, { x: Math.cos(degToRad(d)), y: Math.sin(degToRad(d)) });
    close(arc.sweep, -TAU);
    expect(updateArc(arc, O)).toBe(arc);
    expect(arc.radius).toBe(10);
  });
});

describe('constructions: degenerate cases', () => {
  it('parallel and coincident lines do not intersect', () => {
    expect(
      intersectLines(lineThrough(O, { x: 1, y: 0 }), lineThrough({ x: 0, y: 1 }, { x: 1, y: 1 })),
    ).toBeNull();
    expect(intersectSegments(O, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 })).toBeNull();
  });

  it('segments intersect only within their extent', () => {
    expect(intersectSegments(O, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 2, y: 0 })).toEqual({
      x: 1,
      y: 1,
    });
    expect(intersectSegments(O, { x: 1, y: 1 }, { x: 3, y: 0 }, { x: 3, y: 5 })).toBeNull();
  });

  it('perpendicular foot, bisector and distance to segment', () => {
    expect(perpendicularFoot({ x: 3, y: 5 }, O, { x: 10, y: 0 })).toEqual({ x: 3, y: 0 });
    expect(perpendicularFoot(O, O, O)).toBeNull();
    expect(perpendicularBisector(O, O)).toBeNull();
    expect(defined(perpendicularBisector(O, { x: 4, y: 0 })).point).toEqual({ x: 2, y: 0 });
    expect(distanceToSegment({ x: -3, y: 4 }, O, { x: 10, y: 0 })).toBe(5);
  });

  it('angle bisector of a right angle points at 45°', () => {
    const b = defined(angleBisector({ x: 1, y: 0 }, O, { x: 0, y: 1 }));
    close(Math.atan2(b.direction.y, b.direction.x), Math.PI / 4);
    expect(angleBisector(O, O, { x: 1, y: 0 })).toBeNull();
  });

  it('circle intersections: separate, nested, tangent, concentric', () => {
    expect(
      intersectCircles({ center: O, radius: 1 }, { center: { x: 5, y: 0 }, radius: 1 }),
    ).toEqual([]);
    expect(
      intersectCircles({ center: O, radius: 5 }, { center: { x: 1, y: 0 }, radius: 1 }),
    ).toEqual([]);
    const tangent = intersectCircles(
      { center: O, radius: 2 },
      { center: { x: 4, y: 0 }, radius: 2 },
    );
    expect(tangent).toHaveLength(1);
    close(defined(tangent[0]).x, 2);
    expect(intersectCircles({ center: O, radius: 2 }, { center: O, radius: 2 })).toEqual([]);
  });

  it('line–circle intersections are ordered along the line', () => {
    const pts = intersectLineCircle(lineThrough({ x: -10, y: 0 }, { x: 10, y: 0 }), {
      center: O,
      radius: 3,
    });
    expect(pts.map((p) => p.x)).toEqual([-3, 3]);
    expect(
      intersectLineCircle(lineThrough({ x: 0, y: 5 }, { x: 1, y: 5 }), { center: O, radius: 3 }),
    ).toEqual([]);
  });

  it('regular polygons and incircle', () => {
    const hex = regularPolygon(O, 10, 6);
    expect(hex).toHaveLength(6);
    close(polygonPerimeter(hex), 60);
    expect(regularPolygon(O, 10, 2)).toEqual([]);
    close(defined(incircle(O, { x: 4, y: 0 }, { x: 0, y: 3 })).radius, 1);
    expect(incircle(O, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeNull();
  });
});

describe('divider: degenerate cases', () => {
  it('returns null or safe defaults', () => {
    expect(transferSpan(5, O, O)).toBeNull();
    expect(stepOff(O, O, 1, 3)).toBeNull();
    expect(stepOff(O, { x: 1, y: 0 }, 2, 1.5)).toBeNull();
    expect(defined(stepOff(O, { x: 1, y: 0 }, 2, 3)).map((p) => p.x)).toEqual([0, 2, 4, 6]);
    expect(divideSegment(O, { x: 1, y: 0 }, 0)).toHaveLength(2);
    expect(countSpans(O, { x: 1, y: 0 }, 0)).toBeNull();
    expect(countSpans(O, { x: 0.9, y: 0 }, 0.3)).toEqual({ whole: 3, remainder: 0 });
  });
});

describe('number line: mapping, snapping and jumps', () => {
  const cfg = { min: -5, max: 5, length: 1000 };

  it('maps values to offsets and back', () => {
    expect(valueToOffset(cfg, 0)).toBe(500);
    expect(offsetToValue(cfg, 250)).toBe(-2.5);
  });

  it('snaps and clamps', () => {
    expect(snapValue(cfg, 2.4, 1)).toBe(2);
    expect(snapValue(cfg, 9, 1)).toBe(5);
    expect(snapValue(cfg, 0.26, 0.25)).toBe(0.25);
  });

  it('fraction subdivisions label every tick', () => {
    const ticks = numberLineTicks({
      min: 0,
      max: 2,
      length: 400,
      step: 1,
      subdivisions: 3,
      labels: 'fraction',
    });
    expect(ticks.map((t) => t.label)).toEqual([
      '0',
      '1/4',
      '1/2',
      '3/4',
      '1',
      '1 1/4',
      '1 1/2',
      '1 3/4',
      '2',
    ]);
  });

  it('negative labels use a true minus sign', () => {
    expect(numberLineTicks({ ...cfg, step: 5 }).map((t) => t.label)).toEqual(['−5', '0', '5']);
  });

  it('rejects invalid ranges and runaway tick counts', () => {
    expect(numberLineTicks({ min: 1, max: 1, length: 10 })).toEqual([]);
    expect(numberLineTicks({ min: 0, max: 1e9, length: 10, step: 1 })).toEqual([]);
  });

  it('jump arcs carry a signed label', () => {
    expect(numberLineJump(cfg, 2, -1.5).label).toBe('−3.5');
    const j = numberLineJump(cfg, 0, 3);
    expect(j).toMatchObject({
      label: '+3',
      startOffset: 500,
      endOffset: 800,
      control: { x: 650, y: -150 },
    });
  });
});

describe('timers: edge cases', () => {
  it('pausing past the end finishes the countdown', () => {
    const s = pauseCountdown(startCountdown(createCountdown(1000), 0), 5000);
    expect(s.status).toBe('finished');
    expect(startCountdown(s, 6000)).toBe(s);
  });

  it('duration changes only when not running; adding time works in every state', () => {
    const running = startCountdown(createCountdown(60_000), 0);
    expect(setCountdownDuration(running, 1000)).toBe(running);
    expect(countdownRemaining(addCountdownTime(running, 30_000, 10_000), 10_000)).toBe(80_000);
    const finished = pauseCountdown(running, 70_000);
    expect(addCountdownTime(finished, 60_000, 70_000)).toMatchObject({
      status: 'idle',
      durationMs: 60_000,
    });
    expect(createCountdown(-5).durationMs).toBe(0);
  });

  it('laps and splits', () => {
    let s = startStopwatch(initialStopwatch, 0);
    s = lapStopwatch(s, 1000);
    s = lapStopwatch(s, 2500);
    expect(lapSplits(s.laps)).toEqual([1000, 1500]);
  });

  it('formats clocks and spoken durations', () => {
    expect(formatClock(3_723_000)).toBe('1:02:03');
    expect(formatClock(500, { rounding: 'ceil' })).toBe('0:01');
    expect(formatClock(-1)).toBe('0:00');
    expect(describeDuration(330_000)).toBe('5 minutes 30 seconds');
    expect(describeDuration(3_601_000)).toBe('1 hour 1 second');
    expect(describeDuration(0)).toBe('0 seconds');
  });
});

describe('instrument pose: drag and two-finger gestures', () => {
  it('drag translates without rotating', () => {
    expect(dragPose({ position: { x: 1, y: 1 }, rotation: 0.3 }, O, { x: 5, y: -2 })).toEqual({
      position: { x: 6, y: -1 },
      rotation: 0.3,
    });
  });

  it('two fingers move and rotate rigidly', () => {
    const start = { position: { x: 10, y: 0 }, rotation: 0 };
    const p = twoPointerPose(
      start,
      { x: -1, y: 0 },
      { x: 1, y: 0 },
      { x: 100, y: -1 },
      { x: 100, y: 1 },
    );
    close(p.rotation, Math.PI / 2);
    close(p.position.x, 100);
    close(p.position.y, 10);
  });
});

describe('number formatting', () => {
  it.each([
    [-0, '0'],
    [1e-7, '1e-7'],
    [0.000001, '0.000001'],
    [123456789012345, '1.23456789012e+14'],
    [NaN, 'NaN'],
  ])('formatNumber(%d) = %s', (v, e) => expect(formatNumber(v)).toBe(e));
});

describe('precision envelope: coordinates up to 1e6 (numerical-precision.md)', () => {
  const OFF = { x: 1e6, y: -1e6 };
  const at = (x: number, y: number) => ({ x: OFF.x + x, y: OFF.y + y });

  it('constructions far from the origin stay within 1e-6 of the origin-based result', () => {
    const cc = defined(circumcircle(at(0, 0), at(4, 0), at(0, 3)));
    close(cc.center.x - OFF.x, 2);
    close(cc.center.y - OFF.y, 1.5);
    close(cc.radius, 2.5);
    const ic = defined(incircle(at(0, 0), at(4, 0), at(0, 3)));
    close(ic.radius, 1);
    const pts = intersectCircles({ center: at(0, 0), radius: 5 }, { center: at(8, 0), radius: 5 });
    close(defined(pts[0]).x - OFF.x, 4);
    close(Math.abs(defined(pts[0]).y - OFF.y), 3);
  });

  it('polygon area is translation-invariant (non-integer vertices at 1e6)', () => {
    const tri = [at(0.1, 0.2), at(4.3, 0.2), at(0.1, 3.7)];
    close(polygonArea(tri), (4.2 * 3.5) / 2, 1e-9);
    const hexFar = regularPolygon(at(0.37, 0.91), 10.5, 6);
    const hexNear = regularPolygon({ x: 0.37, y: 0.91 }, 10.5, 6);
    close(polygonArea(hexFar), polygonArea(hexNear), 1e-8);
  });

  it('compass arcs far from the origin keep their radius to 1e-6', () => {
    for (const p of arcPoints(at(0, 0), 123.45, 0.3, 4)) close(distance(p, at(0, 0)), 123.45);
  });

  it('nearly parallel lines (angle 1e-9 rad) still intersect; 1e-13 rad is treated as parallel', () => {
    const base = lineThrough(O, { x: 1, y: 0 });
    expect(
      intersectLines(base, { point: { x: 0, y: 1 }, direction: { x: 1, y: -1e-9 } }),
    ).not.toBeNull();
    expect(
      intersectLines(base, { point: { x: 0, y: 1 }, direction: { x: 1, y: -1e-13 } }),
    ).toBeNull();
  });
});
