// The AI package validates proposals against the canonical canvas v1 schemas in @cat/contracts
// (CR-A6-4). These tests pin what proposal validation derives from them.
import { ElementSchema } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import { baseDocument, STROKE_ID, TEXT_ID } from '../test-support/fixtures';
import { ELEMENT_KEYS, OPTIONAL_ELEMENT_KEYS } from './canvas-view';

const doc = baseDocument();

describe('canvas view on @cat/contracts', () => {
  it('the contract §17 base document elements are valid canonical canvas v1 elements', () => {
    expect(ElementSchema.safeParse(doc.elements[STROKE_ID]).success).toBe(true);
    expect(ElementSchema.safeParse(doc.elements[TEXT_ID]).success).toBe(true);
  });

  it('lists the keys of every element type, including the base fields', () => {
    for (const keys of Object.values(ELEMENT_KEYS)) {
      for (const base of ['id', 'type', 'pageId', 'index', 'x', 'y', 'rotation', 'opacity']) {
        expect(keys.has(base)).toBe(true);
      }
    }
    expect(ELEMENT_KEYS.text.has('fontSize')).toBe(true);
    expect(ELEMENT_KEYS.text.has('width')).toBe(true);
    expect(ELEMENT_KEYS.shape.has('label')).toBe(true);
    expect(ELEMENT_KEYS.text.has('label')).toBe(false);
  });

  it('treats only optional fields as removable with null (contract §7.4)', () => {
    for (const key of ['groupId', 'label', 'sides', 'measure', 'handwritingStyle']) {
      expect(OPTIONAL_ELEMENT_KEYS.has(key)).toBe(true);
    }
    // Nullable but required fields are set to null, never removed.
    for (const key of ['width', 'stroke', 'fill', 'crop', 'color']) {
      expect(OPTIONAL_ELEMENT_KEYS.has(key)).toBe(false);
    }
  });
});
