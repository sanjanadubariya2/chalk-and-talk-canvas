/**
 * The one Three.js renderer of `teaching-tools/model-3d` (A4-T4). Architect decision on proposal
 * question 2 (2026-12-07): at most one Three.js WebGL context per tab besides PixiJS.
 *
 * - It is created lazily, on the first model drawn, on an offscreen canvas.
 * - Stills on the board and the live view both draw with it and copy the picture into a 2D canvas.
 *   Stills are cached per (model, camera, background, pixel size), so the context can be lost or
 *   freed without losing pictures already on the board.
 * - `dispose()` frees it; the plugin calls it when the last board unmounts and when no model-3d
 *   element remains (`element.ts`). The next model drawn creates it again.
 * - On `webglcontextlost`, uncached stills show the labelled outline and the live view pauses;
 *   on `webglcontextrestored` everything waiting is drawn again.
 * - With no WebGL at all, the renderer reports `unsupported` for good.
 */
import type * as ThreeNs from 'three';
import type { Model3dCamera, Model3dData } from './data';
import { builtinModel, type ModelSpec } from './models';
import { aimCamera, buildScene, disposeTree, loadThree, type Three } from './scene';

/** Longest side of a still, in device pixels. */
export const MAX_STILL_PIXELS = 1024;
/** Still sizes are rounded up to a multiple of this, so small zoom changes reuse the picture. */
export const STILL_PIXEL_STEP = 64;
/** Stills kept in memory, least recently used dropped first. */
export const STILL_CACHE_SIZE = 24;

/** The pixel size for a still of a `width` × `height` box at `scale` device pixels per unit. */
export function stillSize(
  width: number,
  height: number,
  scale: number,
): { width: number; height: number } {
  const w = Math.max(1, width * scale);
  const h = Math.max(1, height * scale);
  const fit = Math.min(1, MAX_STILL_PIXELS / Math.max(w, h));
  const step = (v: number) =>
    Math.min(
      MAX_STILL_PIXELS,
      Math.max(STILL_PIXEL_STEP, Math.ceil((v * fit) / STILL_PIXEL_STEP) * STILL_PIXEL_STEP),
    );
  return { width: step(w), height: step(h) };
}

export type StillState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly bitmap: HTMLCanvasElement }
  | { readonly status: 'unsupported' }
  | { readonly status: 'failed' };

/** What the renderer needs from the outside world; replaced in tests. */
export interface ModelRendererDeps {
  loadThree(): Promise<Three>;
  /** A WebGL renderer on its own offscreen canvas; throws when WebGL is not available. */
  createRenderer(T: Three): ThreeNs.WebGLRenderer;
  createCanvas(): HTMLCanvasElement;
}

export const browserRendererDeps: ModelRendererDeps = {
  loadThree,
  createRenderer: (T) =>
    new T.WebGLRenderer({
      canvas: document.createElement('canvas'),
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    }),
  createCanvas: () => document.createElement('canvas'),
};

export interface StillRequest {
  readonly data: Model3dData;
  readonly width: number;
  readonly height: number;
}

export const stillKey = (r: StillRequest): string => {
  const { model, camera, background } = r.data;
  return [
    model.id,
    camera.yaw,
    camera.pitch,
    camera.distance,
    background ?? '-',
    r.width,
    r.height,
  ].join('|');
};

/** One frame of a model, drawn into `target` (a 2D context) at its canvas size. */
export interface FrameRequest {
  readonly spec: ModelSpec;
  readonly camera: Model3dCamera;
  readonly background: string | null;
  /** Turn of the model about its vertical axis, radians (auto-rotate). Default 0. */
  readonly spin?: number;
}

export type ContextEvent = 'lost' | 'restored' | 'disposed';

export interface ModelRenderer {
  /** The cached still for `request`; starts drawing it when it is not cached. */
  still(request: StillRequest): StillState;
  /** Resolves when the still for `request` is ready, unsupported or failed. */
  whenSettled(request: StillRequest): Promise<StillState>;
  /**
   * Makes the shared context ready (creating it on first use). Resolves false when WebGL is not
   * available.
   */
  ready(): Promise<boolean>;
  /** Draws one frame into `target`. False when the context is not ready or is lost. */
  drawFrame(target: CanvasRenderingContext2D, frame: FrameRequest): boolean;
  /** Lost, restored and disposed notifications, for the live view. */
  onContextEvent(listener: (event: ContextEvent) => void): () => void;
  /** True while a WebGL context exists. */
  hasContext(): boolean;
  /** Frees the context, the scenes and the still cache. The next draw creates them again. */
  dispose(): void;
}

export function createModelRenderer(deps: ModelRendererDeps = browserRendererDeps): ModelRenderer {
  const cache = new Map<string, StillState>();
  const pending = new Map<string, Promise<StillState>>();
  const listeners = new Set<(event: ContextEvent) => void>();
  const scenes = new Map<string, ReturnType<typeof buildScene>>();
  let gl: {
    T: Three;
    renderer: ThreeNs.WebGLRenderer;
    detach: () => void;
    width: number;
    height: number;
  } | null = null;
  let creating: Promise<boolean> | null = null;
  let unsupported = false;
  let lost = false;
  let generation = 0;
  /** Resolved when a lost context is restored, or when the renderer is disposed. */
  let restored: { promise: Promise<void>; resolve: () => void } | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const emit = (event: ContextEvent) => {
    for (const l of [...listeners]) l(event);
  };

  const remember = (key: string, state: StillState) => {
    cache.delete(key);
    cache.set(key, state);
    while (cache.size > STILL_CACHE_SIZE) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  };

  const wake = () => {
    restored?.resolve();
    restored = null;
  };

  function ready(): Promise<boolean> {
    if (unsupported) return Promise.resolve(false);
    if (gl) return Promise.resolve(true);
    const gen = generation;
    creating ??= deps
      .loadThree()
      .then((T) => {
        creating = null;
        // Disposed while Three.js was loading: nothing is created.
        if (gen !== generation) return false;
        try {
          const renderer = deps.createRenderer(T);
          renderer.setPixelRatio(1);
          const canvas = renderer.domElement;
          const onLost = (e: Event) => {
            e.preventDefault(); // allows the browser to restore it
            lost = true;
            if (!restored) {
              let resolve!: () => void;
              const promise = new Promise<void>((r) => {
                resolve = r;
              });
              restored = { promise, resolve };
            }
            emit('lost');
          };
          const onRestored = () => {
            lost = false;
            // Three.js re-initialises its state; geometry is uploaded again on the next render.
            wake();
            emit('restored');
          };
          canvas.addEventListener('webglcontextlost', onLost);
          canvas.addEventListener('webglcontextrestored', onRestored);
          gl = {
            T,
            renderer,
            width: 0,
            height: 0,
            detach: () => {
              canvas.removeEventListener('webglcontextlost', onLost);
              canvas.removeEventListener('webglcontextrestored', onRestored);
            },
          };
          return true;
        } catch {
          unsupported = true;
          return false;
        }
      })
      .catch(() => {
        creating = null;
        return false;
      });
    return creating;
  }

  function sceneFor(T: Three, spec: ModelSpec) {
    let built = scenes.get(spec.id);
    if (!built) {
      built = buildScene(T, spec);
      scenes.set(spec.id, built);
    }
    return built;
  }

  function drawFrame(target: CanvasRenderingContext2D, frame: FrameRequest): boolean {
    if (!gl || lost) return false;
    const { renderer, T } = gl;
    const { width, height } = target.canvas;
    if (width < 1 || height < 1) return false;
    const built = sceneFor(T, frame.spec);
    const model = built.scene.getObjectByName(frame.spec.id);
    if (model) model.rotation.y = frame.spin ?? 0;
    // Resizing reallocates the drawing buffer, so only when the size changes.
    if (gl.width !== width || gl.height !== height) {
      renderer.setSize(width, height, false);
      gl.width = width;
      gl.height = height;
    }
    renderer.setClearColor(frame.background ?? '#000000', frame.background === null ? 0 : 1);
    aimCamera(built.camera, frame.camera, built.radius, width / height);
    renderer.render(built.scene, built.camera);
    target.clearRect(0, 0, width, height);
    target.drawImage(renderer.domElement, 0, 0);
    return true;
  }

  async function drawStill(request: StillRequest): Promise<StillState | null> {
    const spec = builtinModel(request.data.model.id);
    if (!spec) return { status: 'failed' };
    if (!(await ready())) return unsupported ? { status: 'unsupported' } : { status: 'failed' };
    const out = deps.createCanvas();
    out.width = request.width;
    out.height = request.height;
    const ctx = out.getContext('2d');
    if (!ctx) return { status: 'failed' };
    const drawn = drawFrame(ctx, {
      spec,
      camera: request.data.camera,
      background: request.data.background,
    });
    // Lost meanwhile: not cached; the caller waits for the context to come back.
    return drawn ? { status: 'ready', bitmap: out } : null;
  }

  function whenSettled(request: StillRequest): Promise<StillState> {
    const key = stillKey(request);
    const cached = cache.get(key);
    if (cached && cached.status !== 'loading') {
      remember(key, cached);
      return Promise.resolve(cached);
    }
    const running = pending.get(key);
    if (running) return running;
    if (unsupported) return Promise.resolve({ status: 'unsupported' });
    remember(key, { status: 'loading' });
    const gen = generation;
    const job: Promise<StillState> = queue
      .then(async (): Promise<StillState> => {
        for (;;) {
          if (lost && restored) await restored.promise;
          // Disposed: nothing is drawn, so the context is not created again for a closed board.
          if (gen !== generation) return { status: 'failed' };
          const state = await drawStill(request);
          if (state) return state;
          if (!lost) return { status: 'failed' };
        }
      })
      .catch((): StillState => ({ status: 'failed' }))
      .then((state) => {
        if (gen === generation) {
          pending.delete(key);
          remember(key, state);
        }
        return state;
      });
    queue = job;
    pending.set(key, job);
    return job;
  }

  return {
    still(request) {
      if (unsupported) return { status: 'unsupported' };
      const key = stillKey(request);
      const cached = cache.get(key);
      if (cached && cached.status !== 'loading') {
        remember(key, cached);
        return cached;
      }
      void whenSettled(request);
      return { status: 'loading' };
    },
    whenSettled,
    ready,
    drawFrame,
    onContextEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hasContext: () => gl !== null,
    dispose() {
      generation++;
      for (const s of scenes.values()) disposeTree(s.scene);
      scenes.clear();
      if (gl) {
        gl.detach();
        gl.renderer.dispose();
        gl.renderer.forceContextLoss();
        gl = null;
      }
      lost = false;
      wake();
      cache.clear();
      pending.clear();
      emit('disposed');
    },
  };
}
