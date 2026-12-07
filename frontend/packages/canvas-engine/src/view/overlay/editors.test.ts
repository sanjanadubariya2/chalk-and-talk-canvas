import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomElement, ElementId, TextElement } from '../../model/types';
import { docWith, PAGE_ID, rect, text, uid } from '../../test-support/fixtures';
import { PenTool } from '../../tools/pen-tool';
import { SelectTool } from '../../tools/select-tool';
import { TextTool } from '../../tools/text-tool';
import { EngineCore } from '../../engine-core';
import { sequentialIds, testGeometry } from '../../test-support/fixtures';
import { CanvasController, type ControllerEnv } from '../canvas-controller';
import { createPluginRegistry } from '../plugins/registry';
import type { CustomElementDefinition, OverlayHost } from '../plugins/plugin-api';
import type { FrameResult, Renderer } from '../renderer';
import type { FontStackResolver } from '../text-layout';

class FakeRenderer implements Renderer {
  hidden: ReadonlySet<ElementId> = new Set();
  mount = vi.fn(async () => undefined);
  resize() {
    return undefined;
  }
  setDocument() {
    return undefined;
  }
  applyChanges() {
    return undefined;
  }
  setViewport() {
    return undefined;
  }
  setPreview() {
    return undefined;
  }
  setSelection() {
    return undefined;
  }
  setHidden(ids: ReadonlySet<ElementId>) {
    this.hidden = ids;
  }
  renderFrame(): FrameResult {
    return { scene: false, overlay: false, ink: false };
  }
  destroy() {
    return undefined;
  }
}

const env: ControllerEnv = {
  requestFrame: () => 0,
  cancelFrame: () => undefined,
  devicePixelRatio: () => 1,
  watchDpr: () => () => undefined,
  observeResize: () => () => undefined,
};

const DIAL = 'sample/dial';
function dial(over: Partial<CustomElement> = {}): CustomElement {
  return {
    id: uid('d'),
    type: 'custom',
    pageId: PAGE_ID,
    index: 'a5',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: DIAL,
    customVersion: 1,
    data: { value: 1 },
    ...over,
  };
}

async function setup(
  opts: {
    tool?: 'select' | 'pen' | 'text';
    elements?: (CustomElement | TextElement | ReturnType<typeof rect>)[];
    fontStack?: FontStackResolver;
  } = {},
) {
  const plugins = createPluginRegistry();
  const closeEditor = vi.fn();
  const openEditor = vi.fn((_el: CustomElement, host: OverlayHost) => {
    const layer = host.createWorldLayer({
      box: { x: 0, y: 0, width: 100, height: 40 },
      interactive: true,
      label: 'Dial editor',
    });
    layer.element.appendChild(document.createElement('input'));
    return () => {
      closeEditor();
      layer.destroy();
    };
  });
  const def: CustomElementDefinition = {
    customType: DIAL,
    version: 1,
    dataSchema: { safeParse: (d) => ({ success: true, data: d }) },
    render: () => undefined,
    openEditor,
  };
  const unmount = vi.fn();
  const mount = vi.fn((host: OverlayHost) => {
    host.createWorldLayer({ box: { x: 0, y: 0, width: 10, height: 10 } });
    return unmount;
  });
  const unregister = plugins.registerPlugin({
    id: 'sample/p',
    elementTypes: [def],
    overlays: [{ id: 'sample/overlay', mount }],
  });
  const engine = new EngineCore(
    docWith(...(opts.elements ?? [dial(), rect(uid('r'), { x: 300, y: 300 })])),
    { ...testGeometry, plugins },
    sequentialIds(),
  );
  const host = document.createElement('div');
  host.getBoundingClientRect = () =>
    ({ left: 0, top: 0, x: 0, y: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  host.tabIndex = 0;
  document.body.appendChild(host);
  const renderer = new FakeRenderer();
  const tool =
    opts.tool === 'pen' ? new PenTool() : opts.tool === 'text' ? new TextTool() : new SelectTool();
  const controller = new CanvasController({
    host,
    engine,
    pageId: PAGE_ID,
    tool,
    renderer,
    env,
    plugins,
    ...(opts.fontStack ? { fontStack: opts.fontStack } : {}),
  });
  await controller.start();
  return {
    engine,
    host,
    controller,
    renderer,
    openEditor,
    closeEditor,
    mount,
    unmount,
    unregister,
    plugins,
  };
}

const pointer = (
  target: EventTarget,
  type: string,
  x: number,
  y: number,
  extra: PointerEventInit = {},
) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: 'mouse',
      buttons: type === 'pointerup' ? 0 : 1,
      bubbles: true,
      ...extra,
    }),
  );
const click = (target: EventTarget, x: number, y: number) => {
  pointer(target, 'pointerdown', x, y);
  pointer(target, 'pointerup', x, y);
};
const key = (target: EventTarget, k: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }));

afterEach(() => {
  document.body.replaceChildren();
});

describe('overlays in the canvas (plugin-api.md §8)', () => {
  it('mounts registered overlays with the canvas host and unmounts them', async () => {
    const { controller, mount, unmount, unregister } = await setup();
    expect(mount).toHaveBeenCalledWith(controller.overlayHost);
    unregister();
    expect(unmount).toHaveBeenCalledTimes(1);
    controller.destroy();
    expect(unmount).toHaveBeenCalledTimes(1);
  });

  it('keeps pointer and key events from an interactive layer away from the canvas tools', async () => {
    const { engine, controller } = await setup({ tool: 'pen' });
    const layer = controller.overlayHost?.createWorldLayer({
      box: { x: 0, y: 0, width: 50, height: 50 },
      interactive: true,
      label: 'Ruler',
    });
    const body = layer?.element.appendChild(document.createElement('div'));
    pointer(body as HTMLElement, 'pointerdown', 10, 10);
    pointer(body as HTMLElement, 'pointermove', 20, 20);
    pointer(body as HTMLElement, 'pointerup', 30, 30);
    expect(Object.values(engine.doc.elements).filter((e) => e.type === 'stroke')).toHaveLength(0);
    key(body as HTMLElement, 'z', { ctrlKey: true });
    expect(engine.commands.history.canUndo()).toBe(false);
  });

  it('reports the active tool to overlays', async () => {
    const { controller } = await setup();
    const seen: string[] = [];
    controller.overlayHost?.onToolChange((id) => seen.push(id));
    controller.setTool(new PenTool());
    expect(seen).toEqual(['pen']);
    expect(controller.overlayHost?.activeToolId()).toBe('pen');
  });
});

describe('custom element editors (openEditor)', () => {
  it('opens on double-click and on Enter, and closes on Esc, deselection, tool and page switch', async () => {
    const { host, engine, controller, openEditor, closeEditor } = await setup();
    click(host, 50, 50);
    click(host, 50, 50);
    expect(openEditor).toHaveBeenCalledTimes(1);
    expect(openEditor.mock.calls[0]?.[0]).toMatchObject({ id: uid('d') });

    // Esc inside the editor closes it and returns focus to the canvas.
    const input = host.querySelector('[data-cat-overlays] input') as HTMLInputElement;
    key(input, 'Escape');
    expect(closeEditor).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(host);

    // Enter with the element selected opens it again; deselecting closes it.
    expect([...engine.selection.get()]).toEqual([uid('d')]); // Esc did not reach the canvas
    key(host, 'Enter');
    expect(openEditor).toHaveBeenCalledTimes(2);
    engine.selection.clear();
    expect(closeEditor).toHaveBeenCalledTimes(2);

    engine.selection.set([uid('d')]);
    key(host, 'Enter');
    controller.setTool(new PenTool());
    expect(closeEditor).toHaveBeenCalledTimes(3);

    controller.setTool(new SelectTool());
    engine.selection.set([uid('d')]);
    key(host, 'Enter');
    expect(openEditor).toHaveBeenCalledTimes(4);
    controller.setPage(engine.commands.addPage());
    expect(closeEditor).toHaveBeenCalledTimes(4);
  });

  it('does not open for placeholders (unknown or newer data)', async () => {
    const { host, engine, openEditor } = await setup({ elements: [dial({ customVersion: 9 })] });
    engine.selection.set([uid('d')]);
    key(host, 'Enter');
    expect(openEditor).not.toHaveBeenCalled();
  });

  it('closes when the element is deleted', async () => {
    const { host, engine, closeEditor } = await setup();
    engine.selection.set([uid('d')]);
    key(host, 'Enter');
    engine.commands.deleteElements([uid('d')]);
    expect(closeEditor).toHaveBeenCalledTimes(1);
  });
});

describe('text editor overlay (A2-T3)', () => {
  const area = (host: HTMLElement) => host.querySelector('textarea') as HTMLTextAreaElement;

  it('creates a text element from the text tool as one undo step and selects it', async () => {
    const { host, engine } = await setup({ tool: 'text', elements: [] });
    click(host, 100, 120);
    const ta = area(host);
    expect(ta).not.toBeNull();
    expect(document.activeElement).toBe(ta);
    expect(ta.closest('[data-cat-world-layer]')?.getAttribute('aria-label')).toBe('New text');
    ta.value = '<b>Fractions</b>\nhalves';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    key(ta, 'Escape');
    expect(host.querySelector('textarea')).toBeNull();
    const created = Object.values(engine.doc.elements);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      type: 'text',
      x: 100,
      y: 120,
      text: {
        paragraphs: [{ runs: [{ text: '<b>Fractions</b>' }] }, { runs: [{ text: 'halves' }] }],
      },
    });
    expect([...engine.selection.get()]).toEqual([created[0]?.id]);
    engine.commands.undo();
    expect(Object.keys(engine.doc.elements)).toHaveLength(0);
  });

  it('stores nothing for an empty new text', async () => {
    const { host, engine } = await setup({ tool: 'text', elements: [] });
    click(host, 10, 10);
    key(area(host), 'Escape');
    expect(Object.keys(engine.doc.elements)).toHaveLength(0);
    expect(engine.commands.history.canUndo()).toBe(false);
  });

  it('edits existing text on double-click, hides it meanwhile, and keeps formatting', async () => {
    const t = text(uid('t'), {
      x: 0,
      y: 0,
      text: { paragraphs: [{ runs: [{ text: 'one ', bold: true }, { text: 'two' }] }] },
    });
    const { host, engine, renderer } = await setup({ elements: [t] });
    click(host, 35, 12);
    click(host, 35, 12);
    const ta = area(host);
    expect(ta.value).toBe('one two');
    expect([...renderer.hidden]).toEqual([uid('t')]);
    ta.value = 'one two three';
    ta.dispatchEvent(new Event('blur'));
    expect(engine.doc.elements[uid('t')]).toMatchObject({
      text: { paragraphs: [{ runs: [{ text: 'one ', bold: true }, { text: 'two three' }] }] },
    });
    expect(renderer.hidden.size).toBe(0);
    expect(engine.commands.history.undoLabel()).toBe('Edit text');
  });

  it('shows the element in its handwriting font (A2-T6)', async () => {
    const t = text(uid('t'), { fontFamily: 'cursive', handwritingStyle: 'playwrite-gb-j' });
    const fontStack = vi.fn<FontStackResolver>(() => '"Playwrite GB J", cursive');
    const { host } = await setup({ elements: [t], fontStack });
    click(host, 35, 12);
    click(host, 35, 12);
    expect(fontStack).toHaveBeenCalledWith('cursive', 'playwrite-gb-j');
    expect(area(host).style.font).toContain('Playwrite GB J');
  });

  it('deletes text edited to empty, and commits when the tool changes', async () => {
    const { host, engine, controller } = await setup({ elements: [text(uid('t'))] });
    engine.selection.set([uid('t')]);
    key(host, 'Enter');
    area(host).value = '';
    controller.setTool(new PenTool());
    expect(engine.doc.elements[uid('t')]).toBeUndefined();
  });
});
