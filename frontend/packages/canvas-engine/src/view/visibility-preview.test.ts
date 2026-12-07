import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VisibilityMapping } from '../commands/visibility';
import type { CanvasDocument, PageId } from '../model/types';
import { docWith, makeEngine, PAGE_ID, rect, stroke, text, uid } from '../test-support/fixtures';
import { SelectTool } from '../tools/select-tool';
import { CanvasController, type ControllerEnv } from './canvas-controller';
import type { FrameResult, Renderer } from './renderer';

class FakeRenderer implements Renderer {
  documents: { doc: CanvasDocument; pageId: PageId }[] = [];
  changes = 0;
  mount = vi.fn(async () => undefined);
  resize() {
    return undefined;
  }
  setDocument(doc: CanvasDocument, pageId: PageId) {
    this.documents.push({ doc, pageId });
  }
  applyChanges() {
    this.changes++;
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
  renderFrame(): FrameResult {
    return { scene: true, overlay: true, ink: false };
  }
  destroy() {
    return undefined;
  }
  get shown(): CanvasDocument | undefined {
    return this.documents[this.documents.length - 1]?.doc;
  }
}

const env: ControllerEnv = {
  requestFrame: () => 1,
  cancelFrame: () => undefined,
  devicePixelRatio: () => 1,
  watchDpr: () => () => undefined,
  observeResize: () => () => undefined,
};

/** Stand-in for `@cat/ui` `mapInkToSurface` on a dark surface. */
const onDark: VisibilityMapping = (hex) =>
  hex === '#000000' ? { to: '#ffffff', visible: false } : { to: hex, visible: true };

async function setup() {
  const engine = makeEngine(
    docWith(
      stroke(uid('pen'), { color: '#000000' }),
      text(uid('txt'), { color: '#ffcc00' }),
      rect(uid('box'), { x: 300, y: 300 }),
    ),
  );
  const host = document.createElement('div');
  host.getBoundingClientRect = () =>
    ({ left: 0, top: 0, x: 0, y: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  document.body.appendChild(host);
  const renderer = new FakeRenderer();
  const controller = new CanvasController({
    host,
    engine,
    pageId: PAGE_ID,
    tool: new SelectTool(),
    renderer,
    env,
  });
  await controller.start();
  return { engine, renderer, controller };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('CanvasController.previewVisibility (A2-T5, ADR-018)', () => {
  it('draws the proposed colours without changing the document or history', async () => {
    const { engine, renderer, controller } = await setup();
    const doc = engine.doc;
    const snapshot = structuredClone(doc);
    controller.previewVisibility(engine.planVisibility(PAGE_ID, 'graphite', onDark));
    expect(engine.doc).toBe(doc);
    expect(doc).toEqual(snapshot);
    expect(engine.commands.history.canUndo()).toBe(false);
    const shown = renderer.shown;
    expect(shown?.elements[uid('pen')]).toMatchObject({ color: '#ffffff' });
    expect(shown?.elements[uid('box')]).toMatchObject({ stroke: { color: '#ffffff' } });
    // Untouched content is the same object, so the renderer can reuse it.
    expect(shown?.elements[uid('txt')]).toBe(doc.elements[uid('txt')]);
    expect(shown?.pages).toBe(doc.pages);
  });

  it('Cancel restores the real document and leaves it identical', async () => {
    const { engine, renderer, controller } = await setup();
    const doc = engine.doc;
    const snapshot = structuredClone(doc);
    const cancel = controller.previewVisibility(engine.planVisibility(PAGE_ID, 'graphite', onDark));
    cancel();
    expect(renderer.shown).toBe(doc);
    expect(engine.doc).toBe(doc);
    expect(engine.doc).toEqual(snapshot);
    expect(engine.commands.history.canUndo()).toBe(false);
    const count = renderer.documents.length;
    cancel();
    expect(renderer.documents).toHaveLength(count);
  });

  it('Apply ends the preview and shows the applied document', async () => {
    const { engine, renderer, controller } = await setup();
    const plan = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    const cancel = controller.previewVisibility(plan);
    engine.commands.applyVisibility(plan);
    expect(renderer.shown).toBe(engine.doc);
    expect(engine.doc.elements[uid('pen')]).toMatchObject({ color: '#ffffff' });
    const count = renderer.documents.length;
    cancel();
    expect(renderer.documents).toHaveLength(count);
    renderer.changes = 0;
    engine.commands.undo();
    expect(renderer.changes).toBe(1);
  });

  it('any other document change, a page switch or a newer preview ends it', async () => {
    const { engine, renderer, controller } = await setup();
    const plan = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    controller.previewVisibility(plan);
    engine.commands.updateElements([{ id: uid('txt'), changes: { x: 5 } }]);
    expect(renderer.shown).toBe(engine.doc);

    controller.previewVisibility(plan);
    controller.previewVisibility(plan);
    expect(renderer.shown?.elements[uid('pen')]).toMatchObject({ color: '#ffffff' });
    const cancelLatest = controller.previewVisibility(plan);
    cancelLatest();
    expect(renderer.shown).toBe(engine.doc);
  });

  it('previews nothing for a stale change', async () => {
    const { engine, renderer, controller } = await setup();
    const plan = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    engine.commands.updateElements([{ id: uid('pen'), changes: { color: '#ff0000' } }]);
    controller.previewVisibility(plan);
    expect(renderer.shown?.elements[uid('pen')]).toMatchObject({ color: '#ff0000' });
    expect(renderer.shown?.elements[uid('box')]).toMatchObject({ stroke: { color: '#ffffff' } });
  });
});
