/**
 * Test fixture: a sample plugin written only against the public entry points, as Agents 4, 5 and
 * 6 will write theirs (plugin-api.md; A2-T3 acceptance: "a sample plugin in tests registers a
 * custom element and a tool without touching engine internals"). Not exported.
 */
import {
  indicesOnTop,
  type CustomElement,
  type DataParseResult,
  type DataSchema,
} from '../../index';
import type { CanvasPlugin, CustomElementDefinition, RenderContext } from '../index';

export interface DialData {
  readonly value: number;
  readonly max: number;
  /** Optional caption; plain text, drawn literally (plugin-api.md §1.6). */
  readonly label?: string;
}

/** A hand-written validator: plugins need not depend on Zod. */
export const dialSchema: DataSchema<DialData> = {
  safeParse(data: unknown): DataParseResult<DialData> {
    const d = data as Partial<DialData> | null;
    if (
      typeof d === 'object' &&
      d !== null &&
      typeof d.value === 'number' &&
      typeof d.max === 'number' &&
      d.max > 0 &&
      d.value >= 0 &&
      d.value <= d.max &&
      (d.label === undefined || typeof d.label === 'string')
    ) {
      return {
        success: true,
        data: { value: d.value, max: d.max, ...(d.label === undefined ? {} : { label: d.label }) },
      };
    }
    return {
      success: false,
      error: { issues: [{ path: [], message: 'Expected 0 ≤ value ≤ max' }] },
    };
  },
};

export const DIAL_TYPE = 'sample/dial';
export const DIAL_TOOL = 'sample/dial-tool';

export const dial: CustomElementDefinition<DialData> = {
  customType: DIAL_TYPE,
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
    ctx.text(el.data.label ?? String(el.data.value), c, {
      fontFamily: 'sans',
      fontSize: r / 2,
      color: '#1E1E1E',
      align: 'center',
      baseline: 'middle',
    });
  },
};

/** Places a 100 × 100 dial centred on the pointer, as one undo step. */
export const dialPlugin: CanvasPlugin = {
  id: 'sample/dials',
  elementTypes: [dial],
  tools: [
    {
      id: DIAL_TOOL,
      label: 'Dial',
      create: () => ({
        id: DIAL_TOOL,
        onPointerDown(e, ctx) {
          const { engine, pageId } = ctx;
          const [index] = indicesOnTop(engine.doc.elements, pageId, 1);
          if (index === undefined) return;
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
            customType: DIAL_TYPE,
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
