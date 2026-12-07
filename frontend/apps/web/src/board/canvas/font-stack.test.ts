import { FONT_STACKS } from '@cat/canvas-engine/view';
import { createHandwritingRegistry, type HandwritingFont } from '@cat/ui';
import { describe, expect, it } from 'vitest';
import { createBoardFontStack } from './font-stack';

/** A deployment-registered cursive font, test fixture only. */
const SCHOOL_CURSIVE: HandwritingFont = {
  id: 'test-school-cursive',
  style: 'cursive',
  label: 'School cursive',
  family: 'Test School Cursive',
  fallback: 'cursive',
  package: 'test-fixture',
  weight: 400,
  scripts: ['Latn'],
  description: 'Test fixture',
};

describe('board font stack', () => {
  const stack = createBoardFontStack();

  it('uses the bundled handwriting fonts for handwriting and cursive text', () => {
    expect(stack('handwriting')).toMatch(/^'Playpen Sans', /);
    expect(stack('cursive')).toMatch(/^'Playwrite GB J', /);
  });

  it('keeps the engine stacks for the other families', () => {
    expect(stack('sans')).toBe(FONT_STACKS.sans);
    expect(stack('mono')).toBe(FONT_STACKS.mono);
  });

  it('honours an element handwritingStyle and falls back for unknown or wrong-style ids', () => {
    const registry = createHandwritingRegistry({ fonts: [SCHOOL_CURSIVE] });
    const custom = createBoardFontStack(registry);
    expect(custom('cursive', SCHOOL_CURSIVE.id)).toBe("'Test School Cursive', cursive");
    expect(custom('cursive', 'no-such-font')).toMatch(/^'Playwrite GB J', /);
    expect(custom('handwriting', SCHOOL_CURSIVE.id)).toMatch(/^'Playpen Sans', /);
  });

  it('applies the locale defaults of the registry it is given', () => {
    const registry = createHandwritingRegistry({
      fonts: [SCHOOL_CURSIVE],
      localeDefaults: { 'en-US': { cursive: SCHOOL_CURSIVE.id } },
    });
    expect(createBoardFontStack(registry, 'en-US')('cursive')).toMatch(/^'Test School Cursive'/);
    expect(createBoardFontStack(registry, 'fr')('cursive')).toMatch(/^'Playwrite GB J'/);
  });
});
