// @vitest-environment node
/**
 * Compile-time check of the approved, not yet exported plugin API (plugin-api.md). A sample plugin with one custom
 * element and one tool is written against the proposed types only, using public engine features
 * (`EngineCommands`, `indicesOnTop`). The runtime contract test (registration, rendering, undo)
 * follows in the implementation PR, after approval.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { ElementSchema } from '@cat/contracts';
import { indicesOnTop } from '../../ordering/fractional-order';
import type { CanvasElement, CustomElement } from '../../model/types';
import type { DataParseResult, DataSchema, ElementOperation } from '../../plugins/plugin-api';
import type { CanvasPlugin, CustomElementDefinition, RenderContext } from './plugin-api';
import { must } from '../../util/must';

interface DialData {
  readonly value: number;
  readonly max: number;
}

/** A hand-written validator: plugins need not depend on Zod. */
const dialSchema: DataSchema<DialData> = {
  safeParse(data: unknown): DataParseResult<DialData> {
    const d = data as Partial<DialData> | null;
    if (
      typeof d === 'object' &&
      d !== null &&
      typeof d.value === 'number' &&
      typeof d.max === 'number' &&
      d.max > 0 &&
      d.value >= 0 &&
      d.value <= d.max
    ) {
      return { success: true, data: { value: d.value, max: d.max } };
    }
    return {
      success: false,
      error: { issues: [{ path: [], message: 'Expected 0 ≤ value ≤ max' }] },
    };
  },
};

const dial: CustomElementDefinition<DialData> = {
  customType: 'sample/dial',
  version: 2,
  dataSchema: dialSchema,
  migrate: (data, fromVersion) =>
    fromVersion === 1 ? { ...(data as { value: number }), max: 10 } : data,
  hitTest: (el, p) => {
    const r = Math.min(el.width, el.height) / 2;
    return Math.hypot(p.x - el.width / 2, p.y - el.height / 2) <= r;
  },
  describe: (el) => `Dial at ${el.data.value} of ${el.data.max}`,
  render(el: CustomElement<DialData>, ctx: RenderContext) {
    const c = { x: el.width / 2, y: el.height / 2 };
    const r = Math.min(el.width, el.height) / 2;
    ctx.ellipse(c, { x: r, y: r }, { stroke: { color: '#1E1E1E', width: 2, dash: [6, 4] } });
    const a = (el.data.value / el.data.max) * 2 * Math.PI - Math.PI / 2;
    ctx.path([[c, { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }]], {
      stroke: { color: '#C2185B', width: 3, cap: 'round' },
    });
    ctx.text(String(el.data.value), c, {
      fontFamily: 'sans',
      fontSize: r / 2,
      color: '#1E1E1E',
      align: 'center',
      baseline: 'middle',
    });
  },
};

const plugin: CanvasPlugin = {
  id: 'sample/dials',
  elementTypes: [dial],
  tools: [
    {
      id: 'sample/dial-tool',
      label: 'Dial',
      create: () => ({
        id: 'sample/dial-tool',
        onPointerDown(e, ctx) {
          const { engine, pageId } = ctx;
          const index = must(indicesOnTop(engine.doc.elements, pageId, 1)[0]);
          const el: CustomElement<DialData> = {
            id: engine.newId(),
            type: 'custom',
            pageId,
            index,
            x: e.world.x - 50,
            y: e.world.y - 50,
            width: 100,
            height: 100,
            rotation: 0,
            opacity: 1,
            locked: false,
            customType: 'sample/dial',
            customVersion: 2,
            data: { value: 3, max: 10 },
          };
          engine.commands.insertElements([el], { label: 'Add dial' });
        },
        onPointerMove: () => undefined,
        onPointerUp: () => undefined,
        onPointerCancel: () => undefined,
      }),
    },
  ],
};

describe('plugin API (types only, not yet exported)', () => {
  it('a sample plugin with one element and one tool type-checks against public types', () => {
    expect(plugin.elementTypes?.map((d) => d.customType)).toEqual(['sample/dial']);
    expect(dial.dataSchema.safeParse({ value: 3, max: 10 }).success).toBe(true);
    expect(dial.dataSchema.safeParse({ value: 30, max: 10 }).success).toBe(false);
    expect(dial.migrate?.({ value: 3 }, 1)).toEqual({ value: 3, max: 10 });
  });

  it('a Zod schema satisfies DataSchema without the engine depending on Zod', () => {
    expectTypeOf(ElementSchema).toExtend<DataSchema<CanvasElement>>();
  });

  it('element operations have the shape of Agent 6 ProposalOperation', () => {
    expectTypeOf<{ op: 'delete'; id: string }>().toExtend<ElementOperation>();
    expectTypeOf<{
      op: 'update';
      id: string;
      patch: Record<string, unknown>;
    }>().toExtend<ElementOperation>();
  });
});
