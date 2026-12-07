import type { CanvasDocument, Element, ElementId, PageId } from '../model/types';

/**
 * Improve visibility (A2-T5, ADR-018, MPD §3.4). A background change never recolours content.
 * When content is below 3:1 on the new surface, the app may offer this optional action: the
 * engine plans colour changes, the app shows them with `previewVisibility`, and only an explicit
 * confirmation applies them, as one undo step.
 *
 * The colour mapping is data owned by `@cat/ui` (`mapInkToSurface`, A1-T2); the engine never
 * imports it. The app passes it in, so the engine only ever handles hex colours.
 */

/**
 * The injected mapping for one stored colour on the target surface. `visible` says whether `hex`
 * already reaches 3:1 there; `to` is the proposed colour. `@cat/ui` `mapInkToSurface` fits as is.
 */
export type VisibilityMapping = (
  hex: string,
  targetSurface: string,
) => { readonly to: string; readonly visible: boolean };

/** Which colour of an element a change is for. */
export type VisibilityTarget = 'color' | 'stroke' | 'fill';

export interface VisibilityChange {
  readonly id: ElementId;
  /** `color` for pen strokes and text, `stroke` for line and shape outlines, `fill` for fills. */
  readonly target: VisibilityTarget;
  /** The stored colour when the plan was made. Applying checks it is still the same. */
  readonly from: string;
  readonly to: string;
}

export interface VisibilityPlan {
  readonly pageId: PageId;
  /** The surface the plan was made for, as passed to `planVisibility` (preset id or hex). */
  readonly targetSurface: string;
  /** In page order (bottom to top); an element has at most one change per target. */
  readonly changes: readonly VisibilityChange[];
}

const HEX = /^#[0-9a-fA-F]{6}$/u;

/** The colours of `el` that Improve visibility considers, with where they live. */
function coloursOf(el: Element): { target: VisibilityTarget; hex: string }[] {
  switch (el.type) {
    case 'stroke':
      // Highlighter ink is translucent and light by design: low contrast is its purpose.
      return el.tool === 'pen' ? [{ target: 'color', hex: el.color }] : [];
    case 'text':
      return [{ target: 'color', hex: el.color }];
    case 'line':
      return [{ target: 'stroke', hex: el.stroke.color }];
    case 'shape': {
      // The outline carries a shape's visibility; a fill is considered only without one.
      if (el.stroke) return [{ target: 'stroke', hex: el.stroke.color }];
      return el.fill ? [{ target: 'fill', hex: el.fill.color }] : [];
    }
    default:
      // Images keep their pixels, groups have no colour, and custom element data is the
      // plugin's: none of them is recoloured.
      return [];
  }
}

/**
 * Plans colour changes for content on `pageId` that is below 3:1 on `targetSurface`. Pure: reads
 * `doc`, calls `mapping`, and returns a plan; nothing is changed or recorded. Locked elements are
 * included, since locking prevents accidental moves, not readability fixes.
 *
 * A mapping answer is used only when it marks the colour as not visible and proposes a different,
 * valid `#rrggbb` colour; a mapping that throws or answers anything else leaves that colour out.
 */
export function planVisibility(
  doc: CanvasDocument,
  pageId: PageId,
  targetSurface: string,
  mapping: VisibilityMapping,
): VisibilityPlan {
  const changes: VisibilityChange[] = [];
  if (doc.pages[pageId]) {
    const elements = Object.values(doc.elements)
      .filter((el) => el.pageId === pageId)
      .sort((a, b) => (a.index < b.index ? -1 : a.index > b.index ? 1 : 0));
    for (const el of elements) {
      for (const { target, hex } of coloursOf(el)) {
        const to = proposal(mapping, hex, targetSurface);
        if (to) changes.push({ id: el.id, target, from: hex, to });
      }
    }
  }
  return { pageId, targetSurface, changes };
}

function proposal(mapping: VisibilityMapping, hex: string, surface: string): string | null {
  let answer: ReturnType<VisibilityMapping>;
  try {
    answer = mapping(hex, surface);
  } catch {
    return null;
  }
  if (!answer || answer.visible !== false || typeof answer.to !== 'string') return null;
  if (!HEX.test(answer.to) || answer.to.toLowerCase() === hex.toLowerCase()) return null;
  return answer.to;
}

/** The stored colour a change targets, or `undefined` when the element no longer has it. */
export function currentColour(
  el: Element | undefined,
  target: VisibilityTarget,
): string | undefined {
  if (!el) return undefined;
  if (target === 'color') {
    if (el.type === 'text') return el.color;
    if (el.type === 'stroke' && el.tool === 'pen') return el.color;
    return undefined;
  }
  if (target === 'stroke') {
    if (el.type === 'line') return el.stroke.color;
    if (el.type === 'shape') return el.stroke?.color;
    return undefined;
  }
  return el.type === 'shape' ? el.fill?.color : undefined;
}

/** `el` with the plan's colours for it. Returns new objects; the input is not changed. */
export function recolour(el: Element, changes: readonly VisibilityChange[]): Element {
  let next: Element = el;
  for (const c of changes) {
    if (next.type === 'stroke' || next.type === 'text') {
      if (c.target === 'color') next = { ...next, color: c.to };
    } else if (next.type === 'line') {
      if (c.target === 'stroke') next = { ...next, stroke: { ...next.stroke, color: c.to } };
    } else if (next.type === 'shape') {
      if (c.target === 'stroke' && next.stroke)
        next = { ...next, stroke: { ...next.stroke, color: c.to } };
      else if (c.target === 'fill' && next.fill) next = { ...next, fill: { color: c.to } };
    }
  }
  return next;
}

/** The plan's changes grouped by element id, in plan order. */
export function changesById(plan: VisibilityPlan): Map<ElementId, VisibilityChange[]> {
  const byId = new Map<ElementId, VisibilityChange[]>();
  for (const c of plan.changes) {
    const list = byId.get(c.id);
    if (list) list.push(c);
    else byId.set(c.id, [c]);
  }
  return byId;
}

/**
 * The elements of `doc` recoloured by `plan`, for the preview. Only elements whose planned colours
 * are still current are included, so a stale plan never previews something it would not apply.
 */
export function previewVisibilityElements(
  doc: CanvasDocument,
  plan: VisibilityPlan,
): Map<ElementId, Element> {
  const out = new Map<ElementId, Element>();
  for (const [id, changes] of changesById(plan)) {
    const el = doc.elements[id];
    if (!el || el.pageId !== plan.pageId) continue;
    if (!changes.every((c) => currentColour(el, c.target) === c.from)) continue;
    out.set(id, recolour(el, changes));
  }
  return out;
}
