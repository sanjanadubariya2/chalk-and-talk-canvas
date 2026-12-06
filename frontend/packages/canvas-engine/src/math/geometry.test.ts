// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  boxFromCorners,
  distToPolyline,
  distToSegment,
  normalizeAngle,
  pointInPolygon,
  rotateAbout,
  rotatedBoxBounds,
  round2,
  segmentDistance,
  segmentsIntersect,
  unionBoxes,
} from './geometry';

describe('geometry', () => {
  it('rotates clockwise on screen (+y down) for positive angles', () => {
    const p = rotateAbout({ x: 1, y: 0 }, { x: 0, y: 0 }, Math.PI / 2);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1); // right → down is clockwise on screen
  });

  it('normalises angles to (-π, π]', () => {
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(normalizeAngle(-Math.PI)).toBeCloseTo(Math.PI);
    expect(normalizeAngle(-Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
  });

  it('measures point-to-segment distance including endpoints', () => {
    expect(distToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distToSegment({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distToSegment({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBeCloseTo(Math.SQRT2);
  });

  it('detects crossing, touching and separate segments', () => {
    expect(
      segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }),
    ).toBe(true);
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 })).toBe(
      true,
    );
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(
      false,
    );
    expect(segmentDistance({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(1);
  });

  it('tests point in polygon (even-odd)', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(pointInPolygon({ x: 5, y: 5 }, sq)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, sq)).toBe(false);
    expect(distToPolyline({ x: 5, y: -2 }, sq, true)).toBe(2);
  });

  it('computes rotated bounds', () => {
    const b = rotatedBoxBounds({ x: 0, y: 0, width: 10, height: 10 }, Math.PI / 4);
    expect(b.width).toBeCloseTo(10 * Math.SQRT2);
    expect(b.x + b.width / 2).toBeCloseTo(5);
  });

  it('unions and normalises boxes', () => {
    expect(boxFromCorners({ x: 10, y: 10 }, { x: 0, y: 5 })).toEqual({
      x: 0,
      y: 5,
      width: 10,
      height: 5,
    });
    expect(unionBoxes([])).toBeNull();
    expect(
      unionBoxes([
        { x: 0, y: 0, width: 1, height: 1 },
        { x: 5, y: -5, width: 1, height: 1 },
      ]),
    ).toEqual({
      x: 0,
      y: -5,
      width: 6,
      height: 6,
    });
  });

  it('rounds to 2 dp without negative zero', () => {
    expect(round2(1.005)).toBeCloseTo(1.0, 2);
    expect(round2(3.14159)).toBe(3.14);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
  });
});
