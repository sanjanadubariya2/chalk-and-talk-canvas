import { degToRad, polygonArea } from '../transitional/engine-geometry';
import { describe, expect, it } from 'vitest';
import { defined } from '../test-support/defined';
import { distance } from '../transitional/vec2';
import { angleAtVertex, readingDegrees } from './angles';
import { arcPoints, beginArc, updateArc, isFullCircle } from './compass';
import { circumcircle, intersectCircles, triangleFromSides, triangleAngles } from './constructions';
import { countSpans, divideSegment, transferSpan } from './divider';
import { protractorAngleBetween, protractorReading } from './protractor';
import { constrainToRuler, parseScale, measureLength, snapToRulerEdge } from './ruler';
import { numberLineTicks, formatMixedFraction, niceStep } from '../number-line/number-line';
import {
  createCountdown,
  startCountdown,
  countdownRemaining,
  tickCountdown,
  startStopwatch,
  initialStopwatch,
  pauseStopwatch,
  stopwatchElapsed,
  formatClock,
  parseDuration,
} from '../timer/timer';
import { rotatePose, nudgePose } from '../interaction/instrument-pose';

const close = (a: number, b: number, tol = 1e-6): void =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe('geometry core (1e-6)', () => {
  it('angles: vertex angle and counter-clockwise reading in y-down space', () => {
    close(defined(angleAtVertex({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })), Math.PI / 2);
    close(readingDegrees({ x: 0, y: -1 }), 90); // up on screen = 90°
  });

  it('ruler: snaps to the edge and draws straight along it', () => {
    const ruler = { origin: { x: 0, y: 0 }, angle: degToRad(30), length: 300 };
    const snapped = defined(snapToRulerEdge(ruler, { x: 100, y: 62 }, 10));
    expect(snapped).not.toBeNull();
    const seg = constrainToRuler(ruler, { x: 10, y: 20 }, { x: 200, y: 90 });
    close(Math.atan2(seg.end.y - seg.start.y, seg.end.x - seg.start.x), degToRad(30));
    expect(snapToRulerEdge(ruler, { x: 100, y: 200 }, 10)).toBeNull();
  });

  it('scale: 1:50 and length measurement', () => {
    expect(parseScale('1:50')).toEqual({ ratio: 50 });
    expect(parseScale('abc')).toBeNull();
    const m = measureLength(10, 'cm', { ratio: 50 }, 1);
    expect(m).toEqual({ drawn: 10, real: 500, unit: 'cm' });
  });

  it('protractor: 180° and 360° readings', () => {
    const p180 = { center: { x: 0, y: 0 }, angle: 0, radius: 100, kind: 180 as const };
    const r = defined(protractorReading(p180, { x: 0, y: -50 }));
    close(r.outer, 90);
    close(r.inner, 90);
    expect(defined(protractorReading(p180, { x: 0, y: 50 })).onScale).toBe(false);
    const p360 = { ...p180, kind: 360 as const };
    close(defined(protractorReading(p360, { x: 0, y: 50 })).outer, 270);
    close(defined(protractorAngleBetween(p180, { x: 1, y: 0 }, { x: -1, y: -1 })), 135);
  });

  it('compass: arcs keep the radius and sweeps accumulate past 180°', () => {
    const pts = arcPoints({ x: 5, y: 5 }, 40, 0, Math.PI);
    for (const p of pts) close(distance(p, { x: 5, y: 5 }), 40);
    let arc = beginArc({ x: 0, y: 0 }, { x: 10, y: 0 });
    for (const deg of [90, 180, 270, 359.9, 360, 400])
      arc = updateArc(arc, { x: Math.cos(degToRad(deg)), y: Math.sin(degToRad(deg)) });
    expect(isFullCircle(arc)).toBe(true);
  });

  it('divider and constructions', () => {
    close(distance(defined(transferSpan(5, { x: 0, y: 0 }, { x: 3, y: 4 })), { x: 3, y: 4 }), 0);
    expect(divideSegment({ x: 0, y: 0 }, { x: 9, y: 0 }, 3)[1]).toEqual({ x: 3, y: 0 });
    expect(countSpans({ x: 0, y: 0 }, { x: 10, y: 0 }, 3)).toEqual({ whole: 3, remainder: 1 });
    expect(
      intersectCircles(
        { center: { x: 0, y: 0 }, radius: 5 },
        { center: { x: 8, y: 0 }, radius: 5 },
      ),
    ).toHaveLength(2);
    const c = defined(triangleFromSides({ x: 0, y: 0 }, { x: 4, y: 0 }, 3, 5)); // 3-4-5 right triangle
    close(c.x, 0);
    close(c.y, -3);
    expect(triangleFromSides({ x: 0, y: 0 }, { x: 10, y: 0 }, 1, 1)).toBeNull();
    const angles = defined(triangleAngles({ x: 0, y: 0 }, { x: 4, y: 0 }, c));
    close(angles[0] + angles[1] + angles[2], 180);
    close(
      polygonArea([
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 3 },
      ]),
      6,
    );
    close(defined(circumcircle({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 })).radius, 2.5);
  });
});

describe('number line', () => {
  it('generates drift-free ticks and fraction labels', () => {
    expect(niceStep(10)).toBe(1);
    const ticks = numberLineTicks({ min: 0, max: 0.5, length: 500, step: 0.1 });
    expect(ticks.map((t) => t.label)).toEqual(['0.0', '0.1', '0.2', '0.3', '0.4', '0.5']);
    expect(formatMixedFraction(6, 4)).toBe('1 1/2');
    expect(formatMixedFraction(-3, 4)).toBe('−3/4');
  });
});

describe('timers (timestamp-based)', () => {
  it('countdown is exact over 10 minutes regardless of tick rate', () => {
    let s = startCountdown(createCountdown(600_000), 1000);
    expect(countdownRemaining(s, 1000 + 599_950)).toBe(50);
    const t = tickCountdown(s, 1000 + 600_000);
    expect(t.justFinished).toBe(true);
    s = t.state;
    expect(tickCountdown(s, 1000 + 700_000).justFinished).toBe(false);
  });

  it('stopwatch pauses and formats', () => {
    let s = startStopwatch(initialStopwatch, 0);
    s = pauseStopwatch(s, 61_234);
    expect(stopwatchElapsed(s, 999_999)).toBe(61_234);
    expect(formatClock(61_234, { tenths: true })).toBe('1:01.2');
    expect(parseDuration('1:30')).toBe(90_000);
    expect(parseDuration('1m30s')).toBe(90_000);
    expect(parseDuration('nope')).toBeNull();
  });
});

describe('instrument pose', () => {
  it('rotates with snapping and nudges with the keyboard', () => {
    const pose = { position: { x: 10, y: 0 }, rotation: 0 };
    const r = rotatePose(
      pose,
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
      { snapStep: degToRad(15) },
    );
    close(r.rotation, Math.PI / 2);
    close(r.position.x, 0);
    close(r.position.y, 10);
    expect(defined(nudgePose(pose, { key: 'ArrowRight', shiftKey: true })).position.x).toBe(20);
    close(defined(nudgePose(pose, { key: ']', shiftKey: true })).rotation, degToRad(15));
    expect(nudgePose(pose, { key: 'a' })).toBeNull();
  });
});
