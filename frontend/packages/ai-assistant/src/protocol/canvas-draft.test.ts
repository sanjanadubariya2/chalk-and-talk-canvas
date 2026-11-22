// Reconciliation with the approved canvas schema v1 text (canvas-document-schema.md §4) and the
// limits in Agent 2's engine validator, so the draft never accepts what the engine rejects.
import { describe, expect, it } from 'vitest';
import { baseDocument, STROKE_ID, TEXT_ID } from '../test-support/fixtures';
import { ElementSchema } from './canvas-draft';

const doc = baseDocument();
const stroke = doc.elements[STROKE_ID];
const text = doc.elements[TEXT_ID];

describe('canvas-draft reconciliation', () => {
  it('accepts the canvas schema §7 example elements', () => {
    expect(ElementSchema.safeParse(stroke).success).toBe(true);
    expect(ElementSchema.safeParse(text).success).toBe(true);
  });

  it('stroke points: non-empty triples with pressure 0..1 (§4.1)', () => {
    expect(ElementSchema.safeParse({ ...stroke, points: [] }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...stroke, points: [0, 0, 1.5] }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...stroke, points: [0, 0, 1] }).success).toBe(true);
  });

  it('polygon shapes need sides 3..12 (§4.2)', () => {
    const shape = {
      id: crypto.randomUUID(),
      type: 'shape',
      pageId: text?.pageId,
      index: 'a8',
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      shape: 'polygon',
      width: 10,
      height: 10,
      stroke: null,
      fill: null,
    };
    expect(ElementSchema.safeParse(shape).success).toBe(false);
    expect(ElementSchema.safeParse({ ...shape, sides: 6 }).success).toBe(true);
    expect(ElementSchema.safeParse({ ...shape, sides: 13 }).success).toBe(false);
  });

  it('customType segments start with a letter or digit (§4.7)', () => {
    const custom = {
      id: crypto.randomUUID(),
      type: 'custom',
      pageId: text?.pageId,
      index: 'a9',
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      customVersion: 1,
      width: 10,
      height: 10,
      data: {},
    };
    expect(ElementSchema.safeParse({ ...custom, customType: 'curriculum/pdf-page' }).success).toBe(
      true,
    );
    expect(ElementSchema.safeParse({ ...custom, customType: '-x/pdf' }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...custom, customType: 'x/-pdf' }).success).toBe(false);
  });
});
