import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineCore } from '../../engine-core';
import type {
  CanvasDocument,
  CustomElement,
  Element,
  GroupElement,
  ImageElement,
} from '../../model/types';
import {
  docWith,
  line,
  PAGE_ID,
  rect,
  sequentialIds,
  stroke,
  testGeometry,
  text,
  uid,
} from '../../test-support/fixtures';
import { createPluginRegistry } from '../plugins/registry';
import type { BitmapSource, CustomElementDefinition } from '../plugins/plugin-api';
import { createTextLayout } from '../dom-text';
import { createAssetEmbedder, MAX_EMBED_BYTES } from './asset-embed';
import {
  checkExportBounds,
  exportPageSvg,
  isSafeImageHref,
  pageContentBounds,
  xmlEscape,
  type PageExportOptions,
} from './svg-export';

const layout = createTextLayout((s, font) => s.length * (Number(/(\d+)px/u.exec(font)?.[1]) * 0.5));
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function base(over: Partial<Element> = {}) {
  return { pageId: PAGE_ID, x: 0, y: 0, rotation: 0, opacity: 1, locked: false, ...over };
}

function image(id: string, over: Partial<ImageElement> = {}): ImageElement {
  return {
    ...base(),
    id,
    type: 'image',
    index: 'a8',
    width: 40,
    height: 20,
    assetId: uid('asset'),
    crop: null,
    ...over,
  } as ImageElement;
}

function custom(id: string, over: Partial<CustomElement> = {}): CustomElement {
  return {
    ...base(),
    id,
    type: 'custom',
    index: 'a9',
    width: 50,
    height: 50,
    customType: 'sample/dial',
    customVersion: 1,
    data: { v: 1 },
    ...over,
  } as CustomElement;
}

function setup(elements: Element[], def?: CustomElementDefinition, doc?: CanvasDocument) {
  const plugins = createPluginRegistry();
  if (def) plugins.registerPlugin({ id: 'sample/p', elementTypes: [def] });
  const engine = new EngineCore(
    doc ?? docWith(...elements),
    { ...testGeometry, measureText: layout.measureText, plugins },
    sequentialIds(),
  );
  const options: PageExportOptions = { layoutText: layout.layout, plugins };
  return { engine, options };
}

const count = (s: string, needle: string) => s.split(needle).length - 1;

/** Every opened tag is closed, in order: the output is well-formed. */
function expectBalanced(svg: string) {
  const stack: string[] = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/gu)) {
    const [, close, name, self] = m;
    if (self) continue;
    if (close) expect(stack.pop()).toBe(name);
    else stack.push(name as string);
  }
  expect(stack).toEqual([]);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('exportPageSvg (A2-T7)', () => {
  it('draws the background and every element in page order, reading the document only', async () => {
    const els = [
      rect(uid('box'), { index: 'a1', fill: { color: '#FFCC00' } }),
      stroke(uid('pen'), { index: 'a2', color: '#FF0000' }),
      line(uid('ln'), { index: 'a3', endArrow: 'triangle' }),
      text(uid('txt'), { index: 'a4', color: '#0000FF', y: 100 }),
    ];
    const { engine, options } = setup(els);
    const doc = engine.doc;
    const { svg, bounds } = await exportPageSvg(engine, PAGE_ID, options);
    expect(engine.doc).toBe(doc);
    expect(engine.commands.history.canUndo()).toBe(false);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain(`viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}"`);
    const order = ['#ffcc00', '#ff0000', 'marker-free', '#0000ff'].map((c) =>
      c === 'marker-free' ? svg.indexOf('Z" fill="#000000"') : svg.indexOf(c),
    );
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(svg).toContain(`fill="${doc.pages[PAGE_ID]?.background.color.toLowerCase()}"`);
    expect(svg).toContain('>hello</text>');
    expectBalanced(svg);
  });

  it('escapes all content: text is never markup', async () => {
    const evil = '</text><script>alert(1)</script> & "x" \u0007\uD800';
    const { engine, options } = setup([
      text(uid('t'), { text: { paragraphs: [{ runs: [{ text: evil }] }] } }),
    ]);
    const page = engine.doc.pages[PAGE_ID];
    if (!page) throw new Error('page');
    const { svg } = await exportPageSvg(engine, PAGE_ID, options);
    expect(svg).not.toContain('<script');
    expect(svg).toContain('&lt;/text&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;');
    expect(svg).not.toContain('\u0007');
    expect(xmlEscape("a'😀\uDC00")).toBe('a&apos;😀');
    expectBalanced(svg);
  });

  it('uses the content bounds plus padding, a default area for empty pages, or given bounds', async () => {
    const { engine, options } = setup([rect(uid('r'), { x: 10, y: 20, width: 100, height: 50 })]);
    const b = pageContentBounds(engine, PAGE_ID, 0);
    expect(b.x).toBeLessThanOrEqual(10);
    expect(b.width).toBeGreaterThanOrEqual(100);
    const padded = pageContentBounds(engine, PAGE_ID, 10);
    expect(padded.width).toBeCloseTo(b.width + 20);
    const empty = setup([]);
    expect(pageContentBounds(empty.engine, PAGE_ID)).toEqual({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    });
    const given = await exportPageSvg(engine, PAGE_ID, {
      ...options,
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      background: false,
    });
    expect(given.svg).toContain('width="10" height="10"');
    expect(given.svg).not.toContain('<rect x="0" y="0" width="10"');
    for (const bad of [
      { x: 0, y: 0, width: 0, height: 10 },
      { x: Number.NaN, y: 0, width: 1, height: 1 },
      { x: 0, y: 0, width: 40_000, height: 1 },
    ])
      expect(() => checkExportBounds(bad)).toThrow();
    await expect(exportPageSvg(engine, uid('nope'), options)).rejects.toThrow();
  });

  it('applies element opacity and rotation, and composites a translucent group once', async () => {
    const group: GroupElement = {
      ...base({ opacity: 0.5 }),
      id: uid('g'),
      type: 'group',
      index: 'a5',
    } as GroupElement;
    const els = [
      rect(uid('a'), { index: 'a1', opacity: 0.4, rotation: Math.PI / 2 }),
      group,
      rect(uid('m1'), { index: 'a6', groupId: uid('g') }),
      rect(uid('m2'), { index: 'a7', groupId: uid('g') }),
    ];
    const { engine, options } = setup(els);
    const { svg } = await exportPageSvg(engine, PAGE_ID, options);
    expect(svg).toContain('<g transform="rotate(90 50 25)" opacity="0.4">');
    expect(count(svg, '<g opacity="0.5">')).toBe(1);
    expectBalanced(svg);
  });

  it('embeds images with their crop, and shows a placeholder otherwise', async () => {
    const cropped = image(uid('i1'), { crop: { x: 5, y: 5, width: 10, height: 10 } });
    const missing = image(uid('i2'), { assetId: uid('gone'), index: 'a9' });
    const { engine, options } = setup([cropped, missing]);
    const embedAsset = vi.fn(async (id: string) =>
      id === uid('asset') ? { href: PNG, width: 64, height: 32 } : null,
    );
    const { svg } = await exportPageSvg(engine, PAGE_ID, { ...options, embedAsset });
    expect(svg).toContain(
      'viewBox="5 5 10 10" preserveAspectRatio="none"><image width="64" height="32"',
    );
    expect(svg).toContain(`href="${PNG}"`);
    expect(svg).toContain('Image not available');
    const unsafe = await exportPageSvg(engine, PAGE_ID, {
      ...options,
      embedAsset: async () => ({ href: 'data:image/svg+xml;base64,PHN2Zz4=', width: 1, height: 1 }),
    });
    expect(unsafe.svg).not.toContain('svg+xml');
    expect(isSafeImageHref('https://example.test/a.png')).toBe(false);
    expect(isSafeImageHref(PNG)).toBe(true);
  });

  it("draws custom elements through the plugin's render, or the placeholder", async () => {
    const def: CustomElementDefinition = {
      customType: 'sample/dial',
      version: 1,
      dataSchema: { safeParse: (d) => ({ success: true, data: d }) },
      render: (_el, ctx) => {
        ctx.rect({ x: 0, y: 0, width: 50, height: 50 }, { fill: { color: '#00FF00', alpha: 0.5 } });
        ctx.text(
          '<b>3</b>',
          { x: 25, y: 25 },
          { fontFamily: 'cursive', fontSize: 12, color: '#000000', align: 'center' },
        );
        ctx.text(
          'x',
          { x: 5, y: 5 },
          { fontFamily: 'sans', fontSize: 10, color: '#000000', italic: true, bold: true },
        );
      },
    };
    const els = [
      custom(uid('c1'), { x: 100, y: 200 }),
      custom(uid('c2'), { customType: 'other/unknown', index: 'b0' }),
    ];
    const { engine, options } = setup(els, def);
    const { svg } = await exportPageSvg(engine, PAGE_ID, {
      ...options,
      fontStack: () => '"Playwrite GB J", cursive',
    });
    expect(svg).toContain(
      '<g transform="translate(100 200)"><rect x="0" y="0" width="50" height="50" fill="#00ff00" fill-opacity="0.5"/>',
    );
    expect(svg).toContain('font-family="&quot;Playwrite GB J&quot;, cursive"');
    expect(svg).toContain('&lt;b&gt;3&lt;/b&gt;');
    // CR-A4-6: italic plugin text keeps its style in SVG; upright text has no font-style.
    expect(svg).toMatch(/font-weight="bold" font-style="italic"[^>]*>x<\/text>/u);
    expect(svg).not.toMatch(/font-style="italic"[^>]*>&lt;b&gt;3/u);
    expect(svg).toContain('other/unknown is not available');

    const broken = setup([custom(uid('c3'))], {
      ...def,
      render: () => {
        throw new Error('bug');
      },
    });
    const out = await exportPageSvg(broken.engine, PAGE_ID, broken.options);
    expect(out.svg).toContain('sample/dial could not be drawn');
  });

  it('draws again once plugin assets have loaded', async () => {
    const bitmap = { width: 2, height: 2 } as unknown as BitmapSource;
    const def: CustomElementDefinition = {
      customType: 'sample/dial',
      version: 1,
      dataSchema: { safeParse: (d) => ({ success: true, data: d }) },
      render: (_el, ctx) => {
        const state = ctx.asset(uid('asset'));
        ctx.rect(
          { x: 0, y: 0, width: 5, height: 5 },
          { fill: { color: state.status === 'ready' ? '#FF0000' : '#0000FF' } },
        );
      },
    };
    const { engine, options } = setup([custom(uid('c1'))], def);
    const loadBitmap = vi.fn(async () => bitmap);
    const { svg } = await exportPageSvg(engine, PAGE_ID, { ...options, loadBitmap });
    expect(svg).toContain('fill="#ff0000"');
    expect(svg).not.toContain('fill="#0000ff"');
    expect(loadBitmap).toHaveBeenCalledOnce();
  });
});

describe('createAssetEmbedder', () => {
  const ORIGIN = 'https://board.test';
  const url = (id: string) => `${ORIGIN}/api/v1/assets/${id}/content`;
  // A Response body with its content type, as the server sends it (Node's fetch types).
  const blob = (type: string, size = 4): [ArrayBuffer, ResponseInit] => [
    new ArrayBuffer(size),
    { headers: { 'content-type': type } },
  ];

  it('embeds a same-origin raster image once, as a data URL with its size', async () => {
    const fetch = vi.fn(async () => new Response(...blob('image/png')));
    const e = createAssetEmbedder(async (id) => url(id), {
      origin: ORIGIN,
      fetch,
      decode: async () => ({ width: 3, height: 2 }),
    });
    const a = await e.embedAsset(uid('a'));
    expect(a).toEqual({ href: 'data:image/png;base64,AAAAAA==', width: 3, height: 2 });
    await e.embedAsset(uid('a'));
    expect(fetch).toHaveBeenCalledOnce();
    expect(await e.loadBitmap(uid('a'))).toBeNull();
  });

  it('refuses other origins, other types, oversized files and failures', async () => {
    const make = (res: () => Promise<Response>, resolved = url) =>
      createAssetEmbedder(async (id) => resolved(id), {
        origin: ORIGIN,
        fetch: vi.fn(res),
        decode: async () => ({ width: 1, height: 1 }),
      });
    const id = uid('a');
    expect(
      await make(
        async () => new Response(...blob('image/png')),
        () => 'https://evil.test/x.png',
      ).embedAsset(id),
    ).toBeNull();
    expect(
      await make(async () => new Response(...blob('image/svg+xml'))).embedAsset(id),
    ).toBeNull();
    expect(
      await make(async () => new Response(...blob('image/png', MAX_EMBED_BYTES + 1))).embedAsset(
        id,
      ),
    ).toBeNull();
    expect(await make(async () => new Response('', { status: 404 })).embedAsset(id)).toBeNull();
    expect(
      await make(async () => {
        throw new Error('offline');
      }).embedAsset(id),
    ).toBeNull();
  });
});

describe('shape labels in SVG export (AI contract §7.3 rule 6, #121)', () => {
  it('draws a label on a fill in whichever of #FFFFFF and #1A1A1A contrasts more', async () => {
    const label = (t: string) => ({ paragraphs: [{ runs: [{ text: t }] }] });
    const { engine, options } = setup([
      rect(uid('dark'), { index: 'a1', fill: { color: '#1E3A8A' }, label: label('onDark') }),
      rect(uid('grey'), {
        index: 'a2',
        y: 100,
        fill: { color: '#A0A0A0' },
        label: label('onGrey'),
      }),
      rect(uid('none'), { index: 'a3', y: 200, fill: null, label: label('onPage') }),
    ]);
    const { svg } = await exportPageSvg(engine, PAGE_ID, options);
    const fillOf = (t: string) =>
      new RegExp(`fill="(#[0-9a-f]{6})"[^>]*>${t}</text>`, 'u').exec(svg)?.[1];
    expect(fillOf('onDark')).toBe('#ffffff');
    expect(fillOf('onGrey')).toBe('#1a1a1a');
    expect(fillOf('onPage')).toBe('#1e1e1e');
  });
});
