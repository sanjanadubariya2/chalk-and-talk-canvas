import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { StrokeElement } from '../model/types';
import { docWith, makeEngine, PAGE_ID, rect, uid } from '../test-support/fixtures';
import { PenTool } from '../tools/pen-tool';
import { SelectTool } from '../tools/select-tool';
import type { ToolPreview } from '../tools/tool';
import { CanvasController, KEY_PAN_PX, type ControllerEnv } from './canvas-controller';
import { CanvasView } from './CanvasView';
import { CommandError } from '../commands/commands';
import type {
  FrameResult,
  OperationGhost,
  RenderSize,
  Renderer,
  RendererOptions,
} from './renderer';
import { FONT_STACKS } from './text-layout';

class FakeRenderer implements Renderer {
  mounted: RenderSize | null = null;
  sizes: RenderSize[] = [];
  previews: (ToolPreview | null)[] = [];
  frames = 0;
  /** Frames for which renderFrame asks for another frame (`again`). */
  againFrames = 0;
  changes = 0;
  documents = 0;
  selection: unknown = null;
  destroyed = false;
  viewport = { x: 0, y: 0, zoom: 1 };
  mount = vi.fn(async (_host: HTMLElement, size: RenderSize) => {
    this.mounted = size;
  });
  resize(size: RenderSize) {
    this.sizes.push(size);
  }
  setDocument() {
    this.documents++;
  }
  applyChanges() {
    this.changes++;
  }
  setViewport(vp: { x: number; y: number; zoom: number }) {
    this.viewport = vp;
  }
  setPreview(p: ToolPreview | null) {
    this.previews.push(p);
  }
  setSelection(frame: unknown) {
    this.selection = frame;
  }
  ghosts: (readonly OperationGhost[])[] = [];
  setGhosts(ghosts: readonly OperationGhost[]) {
    this.ghosts.push(ghosts);
  }
  renderFrame(): FrameResult {
    this.frames++;
    const again = this.againFrames > 0;
    if (again) this.againFrames--;
    return { scene: true, overlay: true, ink: false, again };
  }
  destroy() {
    this.destroyed = true;
  }
}

function fakeEnv(dpr = 1) {
  const queue: ((t: number) => void)[] = [];
  let resize: (() => void) | null = null;
  let dprChange: (() => void) | null = null;
  const state = { dpr, requests: 0 };
  const env: ControllerEnv = {
    requestFrame: (cb) => {
      state.requests++;
      queue.push(cb);
      return queue.length;
    },
    cancelFrame: () => undefined,
    devicePixelRatio: () => state.dpr,
    watchDpr: (_d, onChange) => {
      dprChange = onChange;
      return () => (dprChange = null);
    },
    observeResize: (_el, onResize) => {
      resize = onResize;
      return () => (resize = null);
    },
  };
  return {
    env,
    state,
    flush: () => queue.splice(0).forEach((cb) => cb(0)),
    pending: () => queue.length,
    fireResize: () => resize?.(),
    fireDpr: () => dprChange?.(),
  };
}

function makeHost(width = 800, height = 600) {
  const host = document.createElement('div');
  const box = { width, height };
  host.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      x: 0,
      y: 0,
      right: box.width,
      bottom: box.height,
      ...box,
      toJSON: () => box,
    }) as DOMRect;
  document.body.appendChild(host);
  return { host, box };
}

const pointer = (
  host: HTMLElement,
  type: string,
  x: number,
  y: number,
  init: Partial<PointerEventInit> = {},
) =>
  act(() => {
    host.dispatchEvent(
      new PointerEvent(type, {
        clientX: x,
        clientY: y,
        pointerId: 1,
        pointerType: 'pen',
        pressure: 0.6,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
        ...init,
      }),
    );
  });

async function setup(
  opts: { dpr?: number; width?: number; height?: number; tool?: 'pen' | 'select' } = {},
) {
  const engine = makeEngine(
    docWith(rect(uid('r'), { x: 400, y: 400, fill: { color: '#000000' } })),
  );
  const renderer = new FakeRenderer();
  const env = fakeEnv(opts.dpr ?? 1);
  const { host, box } = makeHost(opts.width, opts.height);
  const controller = new CanvasController({
    host,
    engine,
    pageId: PAGE_ID,
    tool: opts.tool === 'select' ? new SelectTool() : new PenTool(),
    renderer,
    env: env.env,
  });
  await controller.start();
  return { engine, renderer, env, host, box, controller };
}

describe('CanvasController', () => {
  it('refreshText lays the page out again and redraws, and is a no-op after destroy', async () => {
    const { controller, renderer, engine } = await setup();
    const rebuild = vi.spyOn(engine.index, 'rebuild');
    const documents = renderer.documents;
    controller.refreshText();
    expect(rebuild).toHaveBeenCalledWith(engine.doc.elements);
    expect(renderer.documents).toBe(documents + 1);
    controller.destroy();
    controller.refreshText();
    expect(renderer.documents).toBe(documents + 1);
  });

  it('mounts at the measured size with a capped backing resolution (ADR-025)', async () => {
    const { renderer } = await setup({ width: 3840, height: 2160, dpr: 1 });
    expect(renderer.mounted).toEqual({ width: 3840, height: 2160, resolution: 0.625, dpr: 1 });
  });

  it('draws with the pen through Pointer Events, using pressure, as one undoable stroke', async () => {
    const { engine, renderer, host, env } = await setup();
    pointer(host, 'pointerdown', 10, 10, { pressure: 0.2 });
    pointer(host, 'pointermove', 20, 15, { pressure: 0.9 });
    pointer(host, 'pointermove', 30, 20, { pressure: 0.9 });
    expect(renderer.previews.at(-1)?.kind).toBe('stroke');
    pointer(host, 'pointerup', 30, 20);
    const strokes = Object.values(engine.doc.elements).filter(
      (e): e is StrokeElement => e.type === 'stroke',
    );
    expect(strokes).toHaveLength(1);
    const pressures = strokes[0]?.points.filter((_, i) => i % 3 === 2) ?? [];
    expect(pressures).toContain(0.9);
    expect(pressures[0]).toBe(0.2);
    env.flush();
    engine.commands.undo();
    expect(Object.values(engine.doc.elements).some((e) => e.type === 'stroke')).toBe(false);
  });

  it('coalesces many events into one frame and renders only when dirty', async () => {
    const { renderer, host, env } = await setup();
    env.flush();
    const before = renderer.frames;
    pointer(host, 'pointerdown', 10, 10);
    for (let i = 0; i < 20; i++) pointer(host, 'pointermove', 10 + i, 10);
    expect(env.pending()).toBe(1);
    env.flush();
    expect(renderer.frames).toBe(before + 1);
    env.flush();
    expect(renderer.frames).toBe(before + 1);
  });

  it('renders again while the renderer asks for more frames (ink warm-up), then goes idle', async () => {
    const { renderer, env, controller } = await setup();
    env.flush();
    const before = renderer.frames;
    renderer.againFrames = 3;
    controller.schedule();
    for (let i = 0; i < 6; i++) env.flush();
    expect(renderer.frames).toBe(before + 4); // the scheduled frame plus three requested ones
    expect(env.pending()).toBe(0);
  });

  it('palm rejection: once a pen is used, a single touch pans instead of drawing', async () => {
    const { engine, renderer, host, controller } = await setup();
    pointer(host, 'pointerdown', 10, 10);
    pointer(host, 'pointerup', 20, 10);
    const count = Object.keys(engine.doc.elements).length;
    const touch = { pointerType: 'touch', pointerId: 5, pressure: 0.5 };
    pointer(host, 'pointerdown', 100, 100, touch);
    pointer(host, 'pointermove', 150, 120, touch);
    pointer(host, 'pointerup', 150, 120, touch);
    expect(Object.keys(engine.doc.elements)).toHaveLength(count);
    expect(controller.getViewport()).toEqual({ x: -50, y: -20, zoom: 1 });
    expect(renderer.viewport).toEqual(controller.getViewport());
  });

  it('two-finger pinch zooms about the fingers', async () => {
    const { host, controller } = await setup();
    const a = { pointerType: 'touch', pointerId: 11, pressure: 0.5 };
    const b = { pointerType: 'touch', pointerId: 12, pressure: 0.5 };
    pointer(host, 'pointerdown', 100, 100, a);
    pointer(host, 'pointerdown', 200, 100, b);
    pointer(host, 'pointermove', 300, 100, b);
    expect(controller.getViewport().zoom).toBeCloseTo(2);
    pointer(host, 'pointerup', 300, 100, b);
    pointer(host, 'pointerup', 100, 100, a);
  });

  it('follows ResizeObserver and DPR changes', async () => {
    const { renderer, env, box } = await setup({ width: 800, height: 600, dpr: 1 });
    box.width = 1000;
    env.fireResize();
    expect(renderer.sizes.at(-1)).toEqual({ width: 1000, height: 600, resolution: 1, dpr: 1 });
    env.state.dpr = 2;
    env.fireDpr();
    expect(renderer.sizes.at(-1)).toEqual({ width: 1000, height: 600, resolution: 2, dpr: 2 });
    env.fireResize(); // unchanged: no reallocation
    expect(renderer.sizes).toHaveLength(2);
  });

  it('is keyboard-operable: zoom, pan, undo', async () => {
    const { engine, host, controller } = await setup();
    host.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    expect(controller.getViewport().zoom).toBeCloseTo(1.25);
    host.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
    expect(controller.getViewport().zoom).toBeCloseTo(1);
    const x = controller.getViewport().x;
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(controller.getViewport().x).toBeCloseTo(x + KEY_PAN_PX);
    pointer(host, 'pointerdown', 10, 10);
    pointer(host, 'pointerup', 30, 10);
    expect(Object.values(engine.doc.elements).some((e) => e.type === 'stroke')).toBe(true);
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(Object.values(engine.doc.elements).some((e) => e.type === 'stroke')).toBe(false);
  });

  it('wheel pans; ctrl+wheel (trackpad pinch) zooms', async () => {
    const { host, controller } = await setup();
    host.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
    expect(controller.getViewport().y).toBeCloseTo(100);
    host.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -50,
        ctrlKey: true,
        clientX: 0,
        clientY: 0,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(controller.getViewport().zoom).toBeGreaterThan(1);
  });

  it('shows the selection frame for the selected element and clears it', async () => {
    const { engine, renderer } = await setup({ tool: 'select' });
    engine.selection.set([uid('r')]);
    expect(renderer.selection).toMatchObject({ box: { x: 400, y: 400, width: 100, height: 50 } });
    engine.selection.clear();
    expect(renderer.selection).toBeNull();
  });

  it('stops handling input and releases the renderer on destroy', async () => {
    const { engine, renderer, host, controller } = await setup();
    controller.destroy();
    expect(renderer.destroyed).toBe(true);
    pointer(host, 'pointerdown', 10, 10);
    pointer(host, 'pointerup', 30, 10);
    expect(Object.values(engine.doc.elements).some((e) => e.type === 'stroke')).toBe(false);
  });
});

describe('CanvasController.previewOperations (plugin-api.md §7)', () => {
  it('shows a ghost without touching the document or the history, and cancels it', async () => {
    const { engine, renderer, env, controller } = await setup();
    env.flush();
    const doc = engine.doc;
    const cancel = controller.previewOperations(PAGE_ID, [
      { op: 'insert', element: rect(uid('n'), { x: 10 }) },
      { op: 'update', id: uid('r'), patch: { x: 5 } },
    ]);
    expect(engine.doc).toBe(doc);
    expect(engine.commands.history.canUndo()).toBe(false);
    expect(engine.selection.get().size).toBe(0);
    const shown = renderer.ghosts.at(-1) ?? [];
    expect(shown).toHaveLength(1);
    expect(shown[0]?.shown.map((e) => [e.id, e.x])).toEqual([
      [uid('n'), 10],
      [uid('r'), 5],
    ]);
    expect(env.pending()).toBe(1); // a frame is scheduled to draw it

    cancel();
    expect(renderer.ghosts.at(-1)).toEqual([]);
    const calls = renderer.ghosts.length;
    cancel(); // idempotent
    expect(renderer.ghosts).toHaveLength(calls);
    expect(engine.doc).toBe(doc);
  });

  it('marks deletions, keeps ghosts independent, and rejects an invalid batch with CommandError', async () => {
    const { engine, renderer, controller } = await setup();
    const a = controller.previewOperations(PAGE_ID, [{ op: 'delete', id: uid('r') }]);
    const b = controller.previewOperations(PAGE_ID, [{ op: 'insert', element: rect(uid('n')) }]);
    expect(renderer.ghosts.at(-1)?.map((g) => g.deleted.length)).toEqual([1, 0]);
    a();
    expect(renderer.ghosts.at(-1)?.map((g) => g.shown[0]?.id)).toEqual([uid('n')]);
    b();

    const calls = renderer.ghosts.length;
    expect(() =>
      controller.previewOperations(PAGE_ID, [
        { op: 'insert', element: rect(uid('n'), { pageId: uid('other') }) },
      ]),
    ).toThrow(CommandError);
    expect(renderer.ghosts).toHaveLength(calls);
    expect(engine.commands.history.canUndo()).toBe(false);
  });
});

describe('<CanvasView>', () => {
  const layoutText = () => ({ width: 10, height: 10, lineHeight: 10, lines: [] });

  it('passes the font stack resolver to the renderer, with the built-in stacks by default', async () => {
    const engine = makeEngine();
    const options: RendererOptions[] = [];
    const create = (o: RendererOptions) => {
      options.push(o);
      return new FakeRenderer();
    };
    const props = { engine, pageId: PAGE_ID, tool: new PenTool(), layoutText, env: fakeEnv().env };
    const { rerender } = render(<CanvasView {...props} createRenderer={create} />);
    await act(() => Promise.resolve());
    expect(options[0]?.fontStack?.('serif')).toBe(FONT_STACKS.serif);
    rerender(
      <CanvasView
        {...props}
        createRenderer={create}
        fontStack={(f, id) => `"${f} ${id}", cursive`}
      />,
    );
    expect(options[0]?.fontStack?.('cursive', 'gb')).toBe('"cursive gb", cursive');
    expect(options).toHaveLength(1);
  });

  it('lays text out again when web fonts finish loading', async () => {
    const fonts = new EventTarget();
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    try {
      const renderer = new FakeRenderer();
      const textLayout = { invalidate: vi.fn() };
      const { unmount } = render(
        <CanvasView
          engine={makeEngine()}
          pageId={PAGE_ID}
          tool={new PenTool()}
          layoutText={layoutText}
          textLayout={textLayout}
          createRenderer={() => renderer}
          env={fakeEnv().env}
        />,
      );
      await act(() => Promise.resolve());
      const documents = renderer.documents;
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(textLayout.invalidate).toHaveBeenCalledOnce();
      expect(renderer.documents).toBe(documents + 1);
      unmount();
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(textLayout.invalidate).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });

  it('renders an accessible, focusable application region and mounts the renderer', async () => {
    const engine = makeEngine();
    const renderer = new FakeRenderer();
    const env = fakeEnv();
    const onController = vi.fn();
    render(
      <CanvasView
        engine={engine}
        pageId={PAGE_ID}
        tool={new PenTool()}
        layoutText={layoutText}
        createRenderer={() => renderer}
        env={env.env}
        onController={onController}
        aria-label="Lesson board"
      />,
    );
    const region = screen.getByRole('application', { name: 'Lesson board' });
    expect(region).toHaveAttribute('tabindex', '0');
    await act(() => Promise.resolve());
    expect(region).toHaveAttribute('data-status', 'ready');
    expect(renderer.mount).toHaveBeenCalledOnce();
    expect(onController).toHaveBeenCalledWith(expect.any(CanvasController));
  });

  it('switches tools without remounting and destroys the renderer on unmount', async () => {
    const engine = makeEngine();
    const renderer = new FakeRenderer();
    const env = fakeEnv();
    let controller: CanvasController | null = null;
    const props = {
      engine,
      pageId: PAGE_ID,
      layoutText,
      createRenderer: () => renderer,
      env: env.env,
      onController: (c: CanvasController | null) => {
        if (c) controller = c;
      },
    };
    const select = new SelectTool();
    const { rerender, unmount } = render(<CanvasView {...props} tool={new PenTool()} />);
    await act(() => Promise.resolve());
    rerender(<CanvasView {...props} tool={select} />);
    expect(renderer.mount).toHaveBeenCalledOnce();
    expect((controller as CanvasController | null)?.activeTool).toBe(select);
    unmount();
    expect(renderer.destroyed).toBe(true);
  });

  it('shows an explicit error when the renderer cannot start', async () => {
    const engine = makeEngine();
    const renderer = new FakeRenderer();
    renderer.mount.mockRejectedValueOnce(new Error('no WebGL'));
    render(
      <CanvasView
        engine={engine}
        pageId={PAGE_ID}
        tool={new PenTool()}
        layoutText={layoutText}
        createRenderer={() => renderer}
        env={fakeEnv().env}
      />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('could not start');
  });
  describe('warm-up while the board loads (engine null)', () => {
    const base = (renderer: FakeRenderer, env: ReturnType<typeof fakeEnv>) => ({
      tool: new PenTool(),
      layoutText,
      createRenderer: vi.fn(() => renderer),
      env: env.env,
    });

    it('mounts the renderer before the engine exists and hands it over without remounting', async () => {
      const renderer = new FakeRenderer();
      renderer.againFrames = 3; // the ink warm-up asks for more frames
      const env = fakeEnv();
      const props = base(renderer, env);
      const onController = vi.fn();
      const { rerender } = render(
        <CanvasView {...props} engine={null} pageId={null} onController={onController} />,
      );
      await act(() => Promise.resolve());
      expect(renderer.mount).toHaveBeenCalledOnce();
      expect(screen.getByRole('application')).toHaveAttribute('data-status', 'loading');
      expect(screen.getByRole('application')).toHaveAttribute('aria-busy', 'true');
      // The warm-up frames run with no document and no controller.
      for (let i = 0; i < 5; i++) env.flush();
      expect(renderer.frames).toBe(4);
      expect(renderer.documents).toBe(0);
      expect(onController).not.toHaveBeenCalled();

      const engine = makeEngine();
      rerender(<CanvasView {...props} engine={engine} pageId={null} onController={onController} />);
      await act(() => Promise.resolve());
      expect(props.createRenderer).toHaveBeenCalledOnce();
      expect(renderer.mount).toHaveBeenCalledOnce();
      expect(renderer.sizes).toHaveLength(1); // resized, not mounted again
      expect(renderer.documents).toBe(1);
      expect(renderer.destroyed).toBe(false);
      expect(screen.getByRole('application')).toHaveAttribute('data-status', 'ready');
      expect(onController).toHaveBeenCalledWith(expect.any(CanvasController));
    });

    it('shows the first page when no page is given', async () => {
      const renderer = new FakeRenderer();
      const setDocument = vi.spyOn(renderer, 'setDocument');
      const engine = makeEngine();
      render(<CanvasView {...base(renderer, fakeEnv())} engine={engine} pageId={null} />);
      await act(() => Promise.resolve());
      expect(setDocument).toHaveBeenCalledWith(engine.doc, PAGE_ID);
    });

    it('destroys a warm renderer that is never claimed (unmounted while loading)', async () => {
      const renderer = new FakeRenderer();
      const { unmount } = render(
        <CanvasView {...base(renderer, fakeEnv())} engine={null} pageId={null} />,
      );
      await act(() => Promise.resolve());
      unmount();
      await act(() => Promise.resolve());
      expect(renderer.destroyed).toBe(true);
    });

    it('creates one renderer under StrictMode double effects', async () => {
      const renderer = new FakeRenderer();
      const props = base(renderer, fakeEnv());
      const { rerender } = render(
        <StrictMode>
          <CanvasView {...props} engine={null} pageId={null} />
        </StrictMode>,
      );
      await act(() => Promise.resolve());
      rerender(
        <StrictMode>
          <CanvasView {...props} engine={makeEngine()} pageId={PAGE_ID} />
        </StrictMode>,
      );
      await act(() => Promise.resolve());
      // The mount-time double run reuses the warm renderer instead of creating a second one.
      expect(props.createRenderer).toHaveBeenCalledOnce();
      expect(renderer.mount).toHaveBeenCalledOnce();
      expect(renderer.destroyed).toBe(false);
      expect(screen.getByRole('application')).toHaveAttribute('data-status', 'ready');
    });

    it('shows the error state when the warm-up mount fails', async () => {
      const renderer = new FakeRenderer();
      renderer.mount.mockRejectedValueOnce(new Error('no WebGL'));
      render(<CanvasView {...base(renderer, fakeEnv())} engine={null} pageId={null} />);
      expect(await screen.findByRole('alert')).toHaveTextContent('could not start');
    });
  });
});
