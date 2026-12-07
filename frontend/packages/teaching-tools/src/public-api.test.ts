import { describe, expect, it } from 'vitest';
import * as api from './index';

/**
 * ADR-012 / module-boundaries §1.1: generic geometry belongs to @cat/canvas-engine.
 * This package must not publish its transitional copies.
 */
const GENERIC_ENGINE_OWNED = [
  // vector maths
  'vec',
  'add',
  'sub',
  'scale',
  'dot',
  'cross',
  'length',
  'distance',
  'lerp',
  'fromAngle',
  'angleOf',
  'normalize',
  'rotateAbout',
  'perp',
  // angles and transforms
  'TAU',
  'degToRad',
  'radToDeg',
  'normalizeRadians',
  'normalizeDegrees',
  'signedAngleDelta',
  // lines and primitives
  'midpoint',
  'lineThrough',
  'intersectLines',
  'intersectSegments',
  'perpendicularFoot',
  'distanceToLine',
  'distanceToSegment',
  'polygonArea',
  'polygonPerimeter',
  'lineToSegment',
] as const;

const TEACHING_OWNED = [
  'perpendicularBisector',
  'perpendicularThrough',
  'parallelThrough',
  'angleBisector',
  'intersectCircles',
  'intersectLineCircle',
  'triangleFromSides',
  'regularPolygon',
  'circumcircle',
  'incircle',
  'triangleAngles',
  'angleAtVertex',
  'readingDegrees',
  'snapAngle',
  'projectOntoRuler',
  'snapToRulerEdge',
  'constrainToRuler',
  'protractorReading',
  'beginArc',
  'updateArc',
  'arcPoints',
  'transferSpan',
  'stepOff',
  'divideSegment',
  'countSpans',
  'numberLineTicks',
  'valueToOffset',
] as const;

describe('public API respects the geometry ownership split', () => {
  it.each(GENERIC_ENGINE_OWNED)('does not export engine-owned %s', (name) => {
    expect(api).not.toHaveProperty(name);
  });

  it.each(TEACHING_OWNED)('exports teaching-owned %s', (name) => {
    expect(typeof (api as Record<string, unknown>)[name]).toBe('function');
  });

  it('exports the approved number-line element (CR-004)', () => {
    for (const name of [
      'validateNumberLineData',
      'numberLineConfigFromData',
      'createNumberLineElement',
      'describeNumberLine',
    ])
      expect(typeof (api as Record<string, unknown>)[name]).toBe('function');
    expect(api).toHaveProperty('numberLinePlugin');
  });
});
