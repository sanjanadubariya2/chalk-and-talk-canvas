import { Container, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { EngineCore } from '../engine-core';
import type { CustomElement, ElementId, ImageElement } from '../model/types';
import {
  docWith,
  line,
  PAGE_ID,
  rect,
  stroke,
  testGeometry,
  text,
  uid,
} from '../test-support/fixtures';
import { createTextLayout } from './dom-text';
import { elementGraphics } from './pixi-draw';
import { PixiRenderer } from './pixi-renderer';
import type { CustomElementDefinition } from './plugins/plugin-api';
import { createPluginRegistry } from './plugins/registry';

/**
 * Every committed element's Graphics is batched (performance.md §4). PixiJS's default batches a
 * Graphics only below 400 vertex attributes and draws larger ones one by one on every frame,
 * which made a 10,000-element page cost about 10 ms of main-thread time per pan/zoom frame.
 * Scene-graph bookkeeping only (jsdom, no WebGL); pixels are compared in the browser bench
 * (`bench -- --scenario fidelity`).
 */
interface Internals {
  entries: Map<ElementId, { node: Container }>;
}

function graphicsIn(node: Container): Graphics[] {
  const out: Graphics[] = [];
  const walk = (c: Container) => {
    if (c instanceof Graphics) out.push(c);
    for (const child of c.children) walk(child);
  };
  walk(node);
  return out;
}

const dial: CustomElementDefinition = {
  customType: 'sample/dial',
  version: 1,
  dataSchema: { safeParse: (data: unknown) => ({ success: true as const, data }) },
  render(el, ctx) {
    ctx.rect(
      { x: 0, y: 0, width: el.width, height: el.height },
      { fill: { color: '#E0F2FE' }, stroke: { color: '#0369A1', width: 3, dash: 'dashed' } },
    );
    ctx.ellipse({ x: 50, y: 25 }, { x: 40, y: 20 }, { stroke: { color: '#7C3AED', width: 2 } });
    ctx.path([Array.from({ length: 300 }, (_, i) => ({ x: i, y: Math.sin(i / 5) * 20 }))], {
      stroke: { color: '#DC2626', width: 4 },
    });
  },
};

describe('element Graphics batching', () => {
  it('creates batched Graphics', () => {
    expect(elementGraphics().context.batchMode).toBe('batch');
  });

  it('batches every element type, including geometry over the 400-attribute threshold', () => {
    const longStroke = Array.from({ length: 600 }, (_, i) => [
      i * 2,
      Math.sin(i / 7) * 30,
      0.5,
    ]).flat();
    const image: ImageElement = {
      id: uid('img'),
      type: 'image',
      pageId: PAGE_ID,
      index: 'y0',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
      rotation: 0,
      opacity: 1,
      locked: false,
      assetId: uid('ast'),
      crop: null,
    };
    const custom: CustomElement = {
      id: uid('dial'),
      type: 'custom',
      pageId: PAGE_ID,
      index: 'z0',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
      rotation: 0,
      opacity: 1,
      locked: false,
      customType: 'sample/dial',
      customVersion: 1,
      data: {},
    };
    const els = [
      rect(uid('rect'), { fill: { color: '#FDE68A' } }),
      rect(uid('ell'), {
        shape: 'ellipse',
        width: 800,
        height: 600,
        stroke: { color: '#000000', width: 3, dash: 'dashed' },
      }),
      rect(uid('star'), { shape: 'star', stroke: { color: '#000000', width: 2, dash: 'dotted' } }),
      line(uid('line'), { startArrow: 'dot', endArrow: 'arrow' }),
      line(uid('smth'), {
        points: [0, 0, 50, 80, 100, 0, 150, 80],
        curve: 'smooth',
        endArrow: 'triangle',
      }),
      stroke(uid('pen'), { points: longStroke }),
      stroke(uid('hl'), { tool: 'highlighter', opacity: 0.4, size: 24 }),
      text(uid('text'), { text: { paragraphs: [{ runs: [{ text: 'under', underline: true }] }] } }),
      image,
      custom,
    ];
    const plugins = createPluginRegistry();
    plugins.registerPlugin({ id: 'sample/dials', elementTypes: [dial] });
    const engine = new EngineCore(docWith(...els), { ...testGeometry, plugins }, () => uid('n'));
    const layout = createTextLayout((s) => s.length * 10);
    const renderer = new PixiRenderer({
      geometry: engine.geometry,
      layoutText: layout.layout,
      queryVisible: () => [],
      customStatus: (el) => engine.customStatus(el),
      plugins,
    });
    renderer.setDocument(engine.doc, PAGE_ID);
    const entries = (renderer as unknown as Internals).entries;
    for (const el of els) {
      const entry = entries.get(el.id);
      expect(entry, el.id).toBeDefined();
      const graphics = graphicsIn(entry?.node ?? new Container());
      expect(graphics.length, `${el.type} ${el.id}`).toBeGreaterThan(0);
      for (const g of graphics) expect(g.context.batchMode, `${el.type} ${el.id}`).toBe('batch');
    }
    renderer.destroy();
  });
});
