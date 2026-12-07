// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PAGE_ID, rect, uid } from '../test-support/fixtures';
import {
  contrastRatio,
  LABEL_NO_FILL,
  LABEL_ON_FILL_DARK,
  LABEL_ON_FILL_LIGHT,
  shapeLabelColour,
  shapeLabelText,
} from './shape-label';

const label = { paragraphs: [{ runs: [{ text: 'Label' }] }] };

describe('shape label colour (AI contract §7.3 rule 6, #121)', () => {
  it('computes WCAG contrast ratios', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  it('picks whichever of #FFFFFF and #1A1A1A contrasts more with the fill', () => {
    expect(shapeLabelColour('#A0A0A0')).toBe(LABEL_ON_FILL_DARK);
    expect(LABEL_ON_FILL_DARK).toBe('#1A1A1A');
    expect(shapeLabelColour('#FFFFFF')).toBe('#1A1A1A');
    expect(shapeLabelColour('#FDE68A')).toBe('#1A1A1A');
    expect(shapeLabelColour('#000000')).toBe('#FFFFFF');
    expect(shapeLabelColour('#1A1A1A')).toBe('#FFFFFF');
    expect(shapeLabelColour('#2563EB')).toBe('#FFFFFF');
    expect(shapeLabelColour('#c0392b')).toBe(LABEL_ON_FILL_LIGHT); // lower case works too
    // Either side of the crossover (relative luminance about 0.20).
    expect(shapeLabelColour('#767676')).toBe('#FFFFFF'); // 4.54 against 3.83
    expect(shapeLabelColour('#808080')).toBe('#1A1A1A'); // 3.95 against 4.41
  });

  it('never picks the colour with the lower ratio', () => {
    for (let v = 0; v < 256; v += 5) {
      const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`;
      const picked = shapeLabelColour(hex);
      const other = picked === LABEL_ON_FILL_LIGHT ? LABEL_ON_FILL_DARK : LABEL_ON_FILL_LIGHT;
      expect(contrastRatio(hex, picked)).toBeGreaterThanOrEqual(contrastRatio(hex, other));
    }
  });

  it('keeps #1E1E1E for a label on a shape without a fill', () => {
    expect(shapeLabelColour(null)).toBe(LABEL_NO_FILL);
    expect(shapeLabelColour(undefined)).toBe('#1E1E1E');
  });

  it('builds the label text element with that colour, or null without visible text', () => {
    const filled = shapeLabelText(rect(uid('a'), { fill: { color: '#1E3A8A' }, label }));
    expect(filled).toMatchObject({ type: 'text', pageId: PAGE_ID, color: '#FFFFFF', text: label });
    expect(shapeLabelText(rect(uid('b'), { fill: null, label }))?.color).toBe('#1E1E1E');
    expect(shapeLabelText(rect(uid('c'), { fill: { color: '#1E3A8A' } }))).toBeNull();
    const blank = { paragraphs: [{ runs: [{ text: '  ' }] }] };
    expect(shapeLabelText(rect(uid('d'), { label: blank }))).toBeNull();
  });
});
