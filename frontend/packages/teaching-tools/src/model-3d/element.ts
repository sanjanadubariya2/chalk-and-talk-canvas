/**
 * The `teaching-tools/model-3d` custom element (ADR-022 Type 2) and its canvas plugin (A4-T4).
 *
 * On the board the model is a still picture (`RenderContext.bitmap`) from the shared offscreen
 * renderer; until it is ready, a labelled outline. Opening the element (double-click or Enter)
 * mounts the live view (`live-view.ts`). Three.js is loaded only on first use (`scene.ts`).
 * Labels come from the built-in model table, never from `data` (plugin-api.md §1.6).
 */
import type { CanvasDocument, CustomElement, ElementId, PageId } from '@cat/canvas-engine';
import type {
  CanvasPlugin,
  CustomElementDefinition,
  OverlayDefinition,
  RenderContext,
} from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import {
  MODEL_3D_CUSTOM_TYPE,
  MODEL_3D_VERSION,
  Model3dDataSchema,
  defaultModel3dData,
  describeModel3d,
  type Model3dData,
} from './data';
import { closeLiveView, openLiveView } from './live-view';
import { builtinModel } from './models';
import { createModelRenderer, stillSize, type ModelRenderer } from './renderer';

export const MODEL_3D_PLUGIN_ID = 'teaching-tools/model-3d';

let shared: ModelRenderer | null = null;
/** The tab's one model renderer (its WebGL context is created on the first model drawn). */
export const modelRenderer = (): ModelRenderer => (shared ??= createModelRenderer());

/** Replaces the shared model renderer (tests). Returns the previous one. */
export function setModelRenderer(next: ModelRenderer | null): ModelRenderer | null {
  const prev = shared;
  shared = next;
  return prev;
}

const OUTLINE = '#64748B';

function renderModel(el: CustomElement<Model3dData>, ctx: RenderContext): void {
  const box = { x: 0, y: 0, width: el.width, height: el.height };
  const spec = builtinModel(el.data.model.id);
  if (!spec) {
    ctx.placeholder(box, '3D model not available');
    return;
  }
  const size = stillSize(el.width, el.height, ctx.zoom * ctx.resolution);
  const state = modelRenderer().still({ data: el.data, ...size });
  switch (state.status) {
    case 'ready':
      ctx.bitmap(state.bitmap, box, { smoothing: true });
      return;
    case 'unsupported':
      ctx.placeholder(box, `3D model: ${spec.name} (needs WebGL, which is not available here)`);
      return;
    case 'failed':
      ctx.placeholder(box, `3D model: ${spec.name} (could not be drawn)`);
      return;
    case 'loading': {
      if (el.data.background !== null) ctx.rect(box, { fill: { color: el.data.background } });
      ctx.rect(box, {
        radius: Math.min(el.width, el.height) * 0.04,
        stroke: { color: OUTLINE, width: 1, screenWidth: true, dash: 'dashed' },
      });
      const fontSize = Math.max(8, Math.min(el.width / 12, el.height / 6, 24));
      ctx.text(
        `3D model: ${spec.name}`,
        { x: el.width / 2, y: el.height / 2 },
        {
          fontFamily: 'sans',
          fontSize,
          color: OUTLINE,
          align: 'center',
          baseline: 'middle',
        },
      );
      const signal = ctx.signal;
      void modelRenderer()
        .whenSettled({ data: el.data, ...size })
        .then(() => {
          if (!signal.aborted) ctx.invalidate();
        });
      return;
    }
  }
}

export const model3dElementDefinition: CustomElementDefinition<Model3dData> = {
  customType: MODEL_3D_CUSTOM_TYPE,
  version: MODEL_3D_VERSION,
  dataSchema: Model3dDataSchema,
  resize: 'free',
  zoomDependent: true,
  describe: (el) => describeModel3d(el.data),
  render: renderModel,
  openEditor: (el, host) => openLiveView(el, host, modelRenderer()),
};

const isModel = (el: { type: string; customType?: string }) =>
  el.type === 'custom' && el.customType === MODEL_3D_CUSTOM_TYPE;
const hasModels = (doc: CanvasDocument) => Object.values(doc.elements).some(isModel);

/** Mounted boards, and whether each has a model-3d element. */
const boards = new Map<symbol, boolean>();

/** Frees the shared WebGL context when no mounted board has a model-3d element left. */
function releaseIfUnused(): void {
  if ([...boards.values()].some(Boolean)) return;
  if (boards.size === 0) closeLiveView();
  if (shared?.hasContext()) shared.dispose();
}

/**
 * Lifecycle only, no DOM: one mount per canvas. Disposes the shared context when the last board
 * unmounts and when no model-3d element remains (Architect decision, 2026-12-07).
 */
const lifecycleOverlay: OverlayDefinition = {
  id: 'teaching-tools/model-3d-lifecycle',
  mount(host) {
    const key = Symbol('board');
    const engine = host.engine;
    boards.set(key, hasModels(engine.doc));
    const stop = engine.store.subscribe((doc, changes) => {
      let has = boards.get(key) ?? false;
      let removed = false;
      for (const id of changes.elements) {
        const el = doc.elements[id];
        if (!el) removed = true;
        else if (isModel(el)) has = true;
      }
      if (removed && has) has = hasModels(doc);
      boards.set(key, has);
      if (!has) releaseIfUnused();
    });
    return () => {
      stop();
      boards.delete(key);
      releaseIfUnused();
    };
  },
};

/** Register with the app's plugin registry: `plugins.registerPlugin(model3dPlugin)`. */
export const model3dPlugin: CanvasPlugin = {
  id: MODEL_3D_PLUGIN_ID,
  elementTypes: [model3dElementDefinition],
  overlays: [lifecycleOverlay],
};

export interface NewModel3dElement {
  readonly id: ElementId;
  readonly pageId: PageId;
  /** Fractional index, for example from `indicesOnTop`. */
  readonly index: string;
  /** Centre of the new element, in world units. */
  readonly centre: Vec2;
  /** A built-in model id (`BUILTIN_MODEL_IDS`). */
  readonly modelId: string;
  /** Side of the square element box, in world units. Default 320. */
  readonly size?: number;
}

/** A new model-3d element with the default camera, ready for `engine.commands.insertElements`. */
export function createModel3dElement(input: NewModel3dElement): CustomElement<Model3dData> {
  const data = Model3dDataSchema.parse(defaultModel3dData(input.modelId));
  const size = Math.round((input.size ?? 320) * 100) / 100;
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  return {
    id: input.id,
    type: 'custom',
    pageId: input.pageId,
    index: input.index,
    x: r2(input.centre.x - size / 2),
    y: r2(input.centre.y - size / 2),
    width: size,
    height: size,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: MODEL_3D_CUSTOM_TYPE,
    customVersion: MODEL_3D_VERSION,
    data,
  };
}
