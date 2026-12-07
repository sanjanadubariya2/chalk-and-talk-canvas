import type { Text } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { rect, testGeometry, uid } from '../test-support/fixtures';
import { drawElement } from './pixi-draw';

/** The canvas (and PNG export, which draws with the same `drawElement`) uses the shared rule. */
describe('shape labels on the canvas (AI contract §7.3 rule 6, #121)', () => {
  const draw = (fill: string | null) => {
    const el = rect(uid('s'), {
      fill: fill === null ? null : { color: fill },
      label: { paragraphs: [{ runs: [{ text: 'Label' }] }] },
    });
    const built = drawElement(el, {
      geometry: testGeometry,
      layoutText: () => ({
        width: 50,
        height: 25,
        lineHeight: 25,
        lines: [
          {
            y: 0,
            width: 50,
            segments: [
              {
                text: 'Label',
                font: '20px sans-serif',
                bold: false,
                italic: false,
                underline: false,
                x: 0,
                width: 50,
              },
            ],
          },
        ],
      }),
      textResolution: 1,
      imageTexture: () => null,
    });
    const [t] = built?.texts ?? [];
    return (t as Text).style.fill;
  };

  it('draws the label in the colour that contrasts more with the fill', () => {
    expect(draw('#1E3A8A')).toBe(0xffffff);
    expect(draw('#A0A0A0')).toBe(0x1a1a1a);
    expect(draw(null)).toBe(0x1e1e1e);
  });
});
