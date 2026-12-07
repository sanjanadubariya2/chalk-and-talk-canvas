import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { createPixiRenderContext, type RenderHooks } from './pixi-render-context';

describe('RenderContext.text styles (plugin-api.md §6)', () => {
  it('draws italic text when asked (CR-A4-6), upright by default', () => {
    const hooks = { textResolution: 1 } as Partial<RenderHooks> as RenderHooks;
    const { ctx, texts } = createPixiRenderContext(new Container(), hooks);
    const style = { fontFamily: 'serif', fontSize: 12, color: '#000000' } as const;
    ctx.text('x', { x: 0, y: 0 }, { ...style, italic: true });
    ctx.text('2', { x: 10, y: 0 }, style);
    expect(texts.map((t) => t.style.fontStyle)).toEqual(['italic', 'normal']);
  });
});
