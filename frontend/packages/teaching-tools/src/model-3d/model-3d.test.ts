/**
 * A4-T4 `teaching-tools/model-3d`: data, built-in models, camera maths, the Three.js scene (real
 * Three.js, no WebGL), the still cache and the element plugin. WebGL itself is not available in
 * jsdom, so the renderers are replaced by recording fakes.
 */
import { createDocument, EngineCore, type CustomElement } from '@cat/canvas-engine';
import {
  createPluginRegistry,
  type OverlayHost,
  type RenderContext,
} from '@cat/canvas-engine/view';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fake2dCanvas, fakeRendererDeps } from '../test-support/model-3d-fakes';
import {
  cameraPosition,
  describeCamera,
  dragCamera,
  keyCamera,
  MIN_VIEW_DISTANCE,
  normalizeCamera,
  zoomCamera,
} from './camera';
import {
  CAMERA_LIMITS,
  DEFAULT_CAMERA,
  defaultModel3dData,
  describeModel3d,
  Model3dDataSchema,
  type Model3dData,
} from './data';
import {
  createModel3dElement,
  model3dElementDefinition,
  model3dPlugin,
  setModelRenderer,
} from './element';
import { BUILTIN_MODEL_IDS, BUILTIN_MODELS, boundingRadius, builtinModel } from './models';
import {
  createModelRenderer,
  MAX_STILL_PIXELS,
  STILL_CACHE_SIZE,
  stillSize,
  type ModelRenderer,
} from './renderer';
import { buildModel, buildScene, disposeTree, type Three } from './scene';

const T = THREE as unknown as Three;
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const ELEMENT = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';

// ---------------------------------------------------------------------------------------------
// Built-in models and data
// ---------------------------------------------------------------------------------------------

describe('built-in models', () => {
  it('has every id the approved proposal lists, once', () => {
    const expected = [
      'cube',
      'cuboid',
      'prism-3',
      'prism-4',
      'prism-5',
      'prism-6',
      'pyramid-3',
      'pyramid-4',
      'pyramid-5',
      'pyramid-6',
      'cylinder',
      'cone',
      'sphere',
      'hemisphere',
      'octahedron',
      'tetrahedron',
      'dodecahedron',
      'icosahedron',
      'water',
      'carbon-dioxide',
      'methane',
      'ammonia',
      'ethane',
      'ethene',
      'benzene',
      'sodium-chloride-lattice',
      'sun',
      'mercury',
      'venus',
      'earth',
      'mars',
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
      'moon',
      'globe-graticule',
    ];
    expect([...BUILTIN_MODEL_IDS].sort()).toEqual([...expected].sort());
    expect(new Set(BUILTIN_MODEL_IDS).size).toBe(BUILTIN_MODEL_IDS.length);
  });

  it('describes every model in plain words', () => {
    for (const spec of BUILTIN_MODELS) {
      const text = describeModel3d(defaultModel3dData(spec.id));
      expect(text).toBe(`3D model: ${spec.name}, ${spec.detail}`);
      expect(spec.parts.length).toBeGreaterThan(0);
    }
    expect(describeModel3d(defaultModel3dData('methane'))).toMatch(/^3D model: methane, /);
  });

  it('colours are #RRGGBB and the bounding radius contains every vertex', () => {
    for (const spec of BUILTIN_MODELS) {
      for (const p of spec.parts) expect(p.color).toMatch(/^#[0-9A-F]{6}$/i);
      const radius = boundingRadius(spec);
      expect(radius).toBeGreaterThan(0);
      const group = buildModel(T, spec);
      group.updateMatrixWorld(true);
      let far = 0;
      const v = new THREE.Vector3();
      group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        const pos = g?.getAttribute('position');
        if (!pos) return;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          far = Math.max(far, v.length());
        }
      });
      expect(far, spec.id).toBeGreaterThan(0);
      expect(far, spec.id).toBeLessThanOrEqual(radius * 1.001 + 1e-9);
      disposeTree(group);
    }
  });

  it('a scene has the model, lights and a camera', () => {
    const spec = builtinModel('saturn');
    if (!spec) throw new Error('no saturn');
    const { scene, camera, radius } = buildScene(T, spec);
    expect(scene.getObjectByName('saturn')).toBeDefined();
    expect(camera.children.some((c) => c instanceof THREE.DirectionalLight)).toBe(true);
    expect(radius).toBe(boundingRadius(spec));
  });
});

describe('Model3dDataSchema', () => {
  const ok = defaultModel3dData('cube');

  it('accepts the defaults for every model', () => {
    for (const id of BUILTIN_MODEL_IDS) {
      expect(Model3dDataSchema.safeParse(defaultModel3dData(id)).success).toBe(true);
    }
    expect(ok.camera).toEqual(DEFAULT_CAMERA);
    expect(() => defaultModel3dData('teapot')).toThrow(RangeError);
  });

  it.each([
    ['an uploaded model (version 2 only)', { ...ok, model: { source: 'asset', assetId: BOARD } }],
    ['an unknown built-in', { ...ok, model: { source: 'builtin', id: 'teapot' } }],
    [
      'a URL',
      { ...ok, model: { source: 'builtin', id: 'cube', url: 'https://example.com/a.glb' } },
    ],
    ['an extra key', { ...ok, extra: 1 }],
    ['yaw out of range', { ...ok, camera: { ...ok.camera, yaw: 181 } }],
    ['pitch out of range', { ...ok, camera: { ...ok.camera, pitch: -90 } }],
    ['distance too small', { ...ok, camera: { ...ok.camera, distance: 0.4 } }],
    ['distance too large', { ...ok, camera: { ...ok.camera, distance: 10.5 } }],
    ['NaN', { ...ok, camera: { ...ok.camera, yaw: Number.NaN } }],
    ['a named colour', { ...ok, background: 'red' }],
    ['a short colour', { ...ok, background: '#FFF' }],
    ['autoRotate as text', { ...ok, autoRotate: 'yes' }],
  ])('rejects %s', (_name, data) => {
    expect(Model3dDataSchema.safeParse(data).success).toBe(false);
  });

  it('accepts the range ends and a background colour', () => {
    const edge: Model3dData = {
      ...ok,
      camera: { yaw: -180, pitch: 89, distance: CAMERA_LIMITS.minDistance },
      background: '#0f172a',
    };
    expect(Model3dDataSchema.safeParse(edge).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------------------------

describe('orbit camera', () => {
  it('wraps yaw and clamps pitch and distance', () => {
    expect(normalizeCamera({ yaw: 190, pitch: 100, distance: 50 })).toEqual({
      yaw: -170,
      pitch: 89,
      distance: 10,
    });
    expect(normalizeCamera({ yaw: -190, pitch: -100, distance: 0.5 })).toEqual({
      yaw: 170,
      pitch: -89,
      distance: MIN_VIEW_DISTANCE,
    });
    expect(normalizeCamera({ yaw: 180, pitch: 0, distance: 3 }).yaw).toBe(180);
    expect(normalizeCamera({ yaw: 540, pitch: 0, distance: 3 }).yaw).toBe(180);
  });

  it('places the camera on a sphere of distance × radius, looking from the front at yaw 0', () => {
    const [x, y, z] = cameraPosition({ yaw: 0, pitch: 0, distance: 3 }, 2);
    expect([x, y, z].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 0, 6]);
    const p = cameraPosition({ yaw: 30, pitch: 20, distance: 2 }, 1.5);
    expect(Math.hypot(...p)).toBeCloseTo(3);
    expect(p[1]).toBeGreaterThan(0);
  });

  it('drags, zooms and answers keys, staying in range', () => {
    expect(dragCamera(DEFAULT_CAMERA, 100, 0).yaw).toBeCloseTo(30 - 40);
    expect(dragCamera(DEFAULT_CAMERA, 0, 1000).pitch).toBe(89);
    expect(zoomCamera(DEFAULT_CAMERA, 2).distance).toBe(6);
    expect(zoomCamera(DEFAULT_CAMERA, 100).distance).toBe(10);
    expect(keyCamera(DEFAULT_CAMERA, 'ArrowLeft')?.yaw).toBe(45);
    expect(keyCamera(DEFAULT_CAMERA, 'ArrowDown')?.pitch).toBe(5);
    expect(keyCamera(DEFAULT_CAMERA, '+')?.distance).toBe(2.4);
    expect(keyCamera(DEFAULT_CAMERA, '-')?.distance).toBe(3.75);
    expect(keyCamera({ yaw: 1, pitch: 2, distance: 4 }, 'Home')).toEqual(DEFAULT_CAMERA);
    expect(keyCamera(DEFAULT_CAMERA, 'a')).toBeNull();
  });

  it('describes the camera for the live region', () => {
    expect(describeCamera({ yaw: 30, pitch: -15, distance: 3 })).toBe(
      'turned 30° left, tilted 15° up, distance 3',
    );
    expect(describeCamera({ yaw: 0, pitch: 0, distance: 2 })).toBe(
      'facing front, level, distance 2',
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Shared renderer and stills
// ---------------------------------------------------------------------------------------------

describe('model renderer', () => {
  let canvas2d: ReturnType<typeof fake2dCanvas>;
  beforeEach(() => {
    canvas2d = fake2dCanvas();
  });
  afterEach(() => canvas2d.restore());

  const request = (id = 'cube', width = 256) => ({
    data: defaultModel3dData(id),
    width,
    height: 256,
  });

  it('sizes stills in steps, capped', () => {
    expect(stillSize(100, 50, 1)).toEqual({ width: 128, height: 64 });
    expect(stillSize(300, 300, 2)).toEqual({ width: 640, height: 640 });
    const big = stillSize(4000, 2000, 2);
    expect(big.width).toBe(MAX_STILL_PIXELS);
    expect(big.height).toBe(512);
  });

  it('creates the context lazily, on the first model drawn, and only once', async () => {
    const fake = fakeRendererDeps(T);
    const models = createModelRenderer(fake.deps);
    expect(models.hasContext()).toBe(false);
    expect(models.still(request()).status).toBe('loading');
    const state = await models.whenSettled(request());
    expect(state.status).toBe('ready');
    expect(models.still(request())).toBe(state);
    await models.whenSettled(request('sphere'));
    expect(fake.created).toHaveLength(1);
    expect(fake.render).toHaveBeenCalledTimes(2);
    expect(canvas2d.drawImage).toHaveBeenCalledTimes(2);
  });

  it('keeps at most STILL_CACHE_SIZE stills', async () => {
    const fake = fakeRendererDeps(T);
    const models = createModelRenderer(fake.deps);
    for (let i = 0; i <= STILL_CACHE_SIZE; i++) {
      await models.whenSettled(request('cube', 64 * (i + 1)));
    }
    expect(fake.render).toHaveBeenCalledTimes(STILL_CACHE_SIZE + 1);
    expect(models.still(request('cube', 64)).status).toBe('loading');
    await models.whenSettled(request('cube', 64));
    expect(fake.render).toHaveBeenCalledTimes(STILL_CACHE_SIZE + 2);
  });

  it('reports unsupported for good when WebGL is missing', async () => {
    const fake = fakeRendererDeps(T, { failWebGl: true });
    const models = createModelRenderer(fake.deps);
    expect((await models.whenSettled(request())).status).toBe('unsupported');
    expect(models.still(request('sphere')).status).toBe('unsupported');
    expect(await models.ready()).toBe(false);
  });

  it('waits out a lost context, then draws again', async () => {
    const fake = fakeRendererDeps(T);
    const models = createModelRenderer(fake.deps);
    const events: string[] = [];
    models.onContextEvent((e) => events.push(e));
    await models.whenSettled(request());
    const lost = new Event('webglcontextlost', { cancelable: true });
    fake.created[0]?.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    // A cached still survives; a new one waits, showing the outline meanwhile.
    expect(models.still(request()).status).toBe('ready');
    expect(models.still(request('cone')).status).toBe('loading');
    let settled = false;
    const waiting = models.whenSettled(request('cone')).then((s) => {
      settled = true;
      return s;
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toBe(false);
    fake.contextEvent('webglcontextrestored');
    expect((await waiting).status).toBe('ready');
    expect(events).toEqual(['lost', 'restored']);
  });

  it('dispose frees the context, scenes and stills; the next draw creates it again', async () => {
    const fake = fakeRendererDeps(T);
    const models = createModelRenderer(fake.deps);
    await models.whenSettled(request());
    models.dispose();
    expect(fake.dispose).toHaveBeenCalledTimes(1);
    expect(fake.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(models.hasContext()).toBe(false);
    expect(models.still(request()).status).toBe('loading');
    await models.whenSettled(request());
    expect(fake.created).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------------------------
// Element plugin
// ---------------------------------------------------------------------------------------------

function fakeRenderContext() {
  const calls: { op: string; args: unknown[] }[] = [];
  const invalidate = vi.fn();
  const rec =
    (op: string) =>
    (...args: unknown[]) =>
      calls.push({ op, args });
  const ctx: RenderContext = {
    zoom: 1,
    resolution: 1,
    signal: new AbortController().signal,
    path: rec('path'),
    rect: rec('rect'),
    ellipse: rec('ellipse'),
    text: rec('text'),
    bitmap: rec('bitmap'),
    placeholder: rec('placeholder'),
    asset: () => ({ status: 'missing' }),
    assetUrl: () => Promise.resolve(null),
    invalidate,
  };
  return { ctx, calls, invalidate };
}

function fakeHost(engine: EngineCore): OverlayHost {
  return {
    engine,
    pageId: () => PAGE,
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    onViewportChange: () => () => undefined,
    worldToScreen: (p) => p,
    screenToWorld: (p) => p,
    activeToolId: () => 'select',
    onToolChange: () => () => undefined,
    createWorldLayer: () => {
      throw new Error('not used');
    },
    previewOperations: () => () => undefined,
    asset: () => Promise.resolve(null),
    focusCanvas: () => undefined,
  };
}

describe('model-3d element', () => {
  let previous: ModelRenderer | null = null;
  let canvas2d: ReturnType<typeof fake2dCanvas>;
  beforeEach(() => {
    canvas2d = fake2dCanvas();
  });
  afterEach(() => {
    setModelRenderer(previous);
    canvas2d.restore();
  });

  const element = (id = ELEMENT, modelId = 'methane'): CustomElement<Model3dData> =>
    createModel3dElement({ id, pageId: PAGE, index: 'a0', centre: { x: 100, y: 100 }, modelId });

  const newEngine = () => {
    const plugins = createPluginRegistry();
    plugins.registerPlugin(model3dPlugin);
    const doc = createDocument({
      boardId: BOARD,
      firstPageId: PAGE,
      now: '2026-12-07T00:00:00.000Z',
    });
    return {
      plugins,
      engine: new EngineCore(
        doc,
        { measureText: () => ({ width: 0, height: 0 }), plugins },
        () => ELEMENT,
      ),
    };
  };

  it('registers and inserts as a valid element', () => {
    const { engine } = newEngine();
    engine.commands.insertElements([element()]);
    const stored = engine.doc.elements[ELEMENT];
    expect(stored?.type).toBe('custom');
    expect(engine.customStatus(stored as CustomElement).kind).toBe('ready');
    expect(model3dElementDefinition.describe?.(element())).toMatch(/^3D model: methane/);
    expect(element()).toMatchObject({ x: -60, y: -60, width: 320, height: 320 });
    expect(() => element(ELEMENT, 'teapot')).toThrow();
  });

  it('draws a labelled outline, then the still once it is ready', async () => {
    const models = createModelRenderer(fakeRendererDeps(T).deps);
    previous = setModelRenderer(models);
    const first = fakeRenderContext();
    model3dElementDefinition.render(element(), first.ctx);
    expect(first.calls.map((c) => c.op)).toEqual(['rect', 'text']);
    expect(first.calls[1]?.args[0]).toBe('3D model: methane');
    await models.whenSettled({ data: element().data, width: 320, height: 320 });
    await Promise.resolve();
    expect(first.invalidate).toHaveBeenCalled();
    const second = fakeRenderContext();
    model3dElementDefinition.render(element(), second.ctx);
    expect(second.calls.map((c) => c.op)).toEqual(['bitmap']);
    expect(second.calls[0]?.args[1]).toEqual({ x: 0, y: 0, width: 320, height: 320 });
  });

  it('shows a placeholder that says why when WebGL is missing', async () => {
    const models = createModelRenderer(fakeRendererDeps(T, { failWebGl: true }).deps);
    previous = setModelRenderer(models);
    await models.whenSettled({ data: element().data, width: 320, height: 320 });
    const { ctx, calls } = fakeRenderContext();
    model3dElementDefinition.render(element(), ctx);
    expect(calls).toEqual([
      {
        op: 'placeholder',
        args: [
          { x: 0, y: 0, width: 320, height: 320 },
          '3D model: methane (needs WebGL, which is not available here)',
        ],
      },
    ]);
  });

  it('disposes the shared context when the board unmounts', async () => {
    const fake = fakeRendererDeps(T);
    const models = createModelRenderer(fake.deps);
    previous = setModelRenderer(models);
    const { engine } = newEngine();
    engine.commands.insertElements([element()]);
    const overlay = model3dPlugin.overlays?.[0];
    if (!overlay) throw new Error('no lifecycle overlay');
    const unmount = overlay.mount(fakeHost(engine));
    model3dElementDefinition.render(element(), fakeRenderContext().ctx);
    await models.whenSettled({ data: element().data, width: 320, height: 320 });
    expect(models.hasContext()).toBe(true);
    unmount();
    expect(fake.dispose).toHaveBeenCalledTimes(1);
    expect(models.hasContext()).toBe(false);
  });

  it('disposes it when the last model-3d element is deleted, not before', async () => {
    const fake = fakeRendererDeps(T);
    const models = createModelRenderer(fake.deps);
    previous = setModelRenderer(models);
    const { engine } = newEngine();
    const second = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11';
    engine.commands.insertElements([element(), { ...element(second, 'cube'), index: 'a1' }]);
    const unmount = model3dPlugin.overlays?.[0]?.mount(fakeHost(engine));
    await models.whenSettled({ data: element().data, width: 320, height: 320 });
    engine.commands.deleteElements([ELEMENT]);
    expect(fake.dispose).not.toHaveBeenCalled();
    engine.commands.deleteElements([second]);
    expect(fake.dispose).toHaveBeenCalledTimes(1);
    // Undo brings a model back; it is drawn with a new context when it is rendered.
    engine.commands.undo();
    await models.whenSettled({ data: element(second, 'cube').data, width: 320, height: 320 });
    expect(fake.created).toHaveLength(2);
    unmount?.();
  });
});
