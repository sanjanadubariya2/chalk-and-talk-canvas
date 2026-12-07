import { describe, expect, it, vi } from 'vitest';
import { EngineCore } from '../engine-core';
import { validateDocument } from '../model/validate';
import { docWith, sequentialIds, testGeometry, text, uid } from '../test-support/fixtures';
import { createCanvasMeasureString, createTextLayout } from './dom-text';
import { Container } from 'pixi.js';
import { familyList } from './pixi-draw';
import { createPixiRenderContext, type RenderHooks } from './plugins/pixi-render-context';
import {
  cssFont,
  defaultFontStack,
  FONT_STACKS,
  layoutText,
  resolveFontStack,
  type FontStackResolver,
  type MeasureString,
} from './text-layout';

/** A stand-in for the app's registry resolver (`@cat/ui` handwritingRegistry, ADR-016). */
const registry: FontStackResolver = (family, id) => {
  if (family === 'cursive') return `"Playwrite ${id ?? 'GB J'}", cursive`;
  if (family === 'handwriting') return `'Patrick Hand', cursive`;
  return FONT_STACKS[family as keyof typeof FONT_STACKS] ?? FONT_STACKS.handwriting;
};

/** Widths depend on the font string, so a changed stack shows up in the layout. */
const fontAware: MeasureString = (s, font) => s.length * (font.includes('Playwrite') ? 12 : 10);

describe('font stack resolution (A2-T6, ADR-016)', () => {
  it('uses the built-in stacks without a resolver, and handwriting for unknown families', () => {
    expect(resolveFontStack(undefined, 'serif')).toBe(FONT_STACKS.serif);
    expect(resolveFontStack(undefined, 'cursive', 'playwrite-gb-j')).toBe(FONT_STACKS.cursive);
    expect(defaultFontStack('fraktur')).toBe(FONT_STACKS.handwriting);
  });

  it('passes the family and handwritingStyle to the injected resolver', () => {
    const resolver = vi.fn(registry);
    expect(resolveFontStack(resolver, 'cursive', 'playwrite-gb-j')).toBe(
      '"Playwrite playwrite-gb-j", cursive',
    );
    expect(resolver).toHaveBeenCalledWith('cursive', 'playwrite-gb-j');
  });

  it('falls back to the built-in stack when the resolver throws or answers nonsense', () => {
    const throwing: FontStackResolver = () => {
      throw new Error('registry bug');
    };
    expect(resolveFontStack(throwing, 'cursive')).toBe(FONT_STACKS.cursive);
    for (const bad of ['', '   ', 'x; color: red', '}', '<b>', 42 as unknown as string]) {
      expect(resolveFontStack(() => bad, 'handwriting')).toBe(FONT_STACKS.handwriting);
    }
  });

  it('builds CSS fonts with the given stack', () => {
    expect(cssFont('cursive', 20, { bold: true }, '"Playwrite GB J", cursive')).toBe(
      'bold 20px "Playwrite GB J", cursive',
    );
  });
});

describe('text layout with handwriting fonts', () => {
  it('lays out and measures with the resolved stack and records it', () => {
    const el = text(uid('t'), { fontFamily: 'cursive', handwritingStyle: 'GB J' });
    const plain = layoutText(el, fontAware);
    const resolved = layoutText(el, fontAware, registry);
    expect(plain.fontStack).toBe(FONT_STACKS.cursive);
    expect(resolved.fontStack).toBe('"Playwrite GB J", cursive');
    expect(resolved.lines[0]?.segments[0]?.font).toContain('"Playwrite GB J", cursive');
    expect(resolved.width).toBeGreaterThan(plain.width);
  });

  it('createTextLayout uses the resolver and lays out again after invalidate()', () => {
    const measure = Object.assign(vi.fn(fontAware), { clear: vi.fn() });
    const layout = createTextLayout(measure, { fontStack: registry });
    const el = text(uid('t'), { fontFamily: 'handwriting' });
    const first = layout.layout(el);
    expect(first.fontStack).toBe(`'Patrick Hand', cursive`);
    expect(layout.layout(el)).toBe(first);
    layout.invalidate();
    expect(measure.clear).toHaveBeenCalledOnce();
    expect(layout.layout(el)).not.toBe(first);
  });

  it('the canvas measurer caches per font string until cleared', () => {
    let width = 5;
    const ctx = { font: '', measureText: vi.fn(() => ({ width }) as TextMetrics) };
    const measure = createCanvasMeasureString(ctx) as MeasureString & { clear(): void };
    expect(measure('ab', '20px x')).toBe(5);
    width = 7;
    expect(measure('ab', '20px x')).toBe(5);
    measure.clear();
    expect(measure('ab', '20px x')).toBe(7);
  });

  it('leaves the document untouched: handwritingStyle round-trips and nothing is stored', () => {
    const el = text(uid('t'), { fontFamily: 'cursive', handwritingStyle: 'playwrite-gb-j' });
    const doc = docWith(el);
    const before = JSON.parse(JSON.stringify(doc)) as unknown;
    const layout = createTextLayout(fontAware, { fontStack: registry });
    const engine = new EngineCore(
      doc,
      { ...testGeometry, measureText: layout.measureText },
      sequentialIds(),
    );
    layout.layout(engine.doc.elements[uid('t')] as typeof el);
    engine.commands.updateElements([{ id: uid('t'), changes: { x: 10 } }]);
    engine.commands.undo();
    expect(JSON.parse(JSON.stringify(engine.doc))).toEqual(before);
    expect(validateDocument(engine.doc)).toEqual({ ok: true });
  });
});

describe('familyList (Pixi font families)', () => {
  it('splits a stack and strips single and double quotes', () => {
    expect(familyList(`"Playwrite GB J", 'Patrick Hand',  cursive ,`)).toEqual([
      'Playwrite GB J',
      'Patrick Hand',
      'cursive',
    ]);
  });
});

describe('RenderContext.text (plugin-api.md §6)', () => {
  it('draws plugin text with the app font stack', () => {
    const hooks = {
      textResolution: 1,
      fontStack: (family: string) => registry(family),
    } as Partial<RenderHooks> as RenderHooks;
    const { ctx, texts } = createPixiRenderContext(new Container(), hooks);
    ctx.text('3 cm', { x: 0, y: 0 }, { fontFamily: 'handwriting', fontSize: 12, color: '#000000' });
    expect(texts[0]?.style.fontFamily).toEqual(['Patrick Hand', 'cursive']);
  });
});
