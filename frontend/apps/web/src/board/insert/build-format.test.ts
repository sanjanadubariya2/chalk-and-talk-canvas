import { describe, expect, it } from 'vitest';
import { buildCentredFormat } from './build-format';

let n = 0;
const newId = () => `id-${String(++n)}`;

describe('buildCentredFormat', () => {
  it('centres the format on the given point', () => {
    const result = buildCentredFormat(
      'process',
      { steps: ['Plan', 'Do', 'Review'] },
      { pageId: 'p1', centre: { x: 500, y: 300 }, newId },
    );
    if (!result.ok) throw new Error(result.error.message);
    const { x, y, width, height } = result.value.bounds;
    expect(x + width / 2).toBeCloseTo(500);
    expect(y + height / 2).toBeCloseTo(300);
    expect(result.value.operations[0]?.element.id).toBe(result.value.groupId);
    expect(result.value.operations.every((o) => o.op === 'insert')).toBe(true);
  });

  it('passes the builder’s error through', () => {
    const result = buildCentredFormat(
      'process',
      { steps: ['Only one'] },
      { pageId: 'p1', centre: { x: 0, y: 0 }, newId },
    );
    expect(result.ok).toBe(false);
  });
});
