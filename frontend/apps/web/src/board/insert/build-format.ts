import type { Vec2 } from '@cat/contracts';
import {
  buildCycle,
  buildMindMap,
  buildProcessFlow,
  buildTChart,
  buildTable,
  buildTimeline,
  buildTree,
  buildVenn,
  type FormatBuildResult,
  type FormatPlacement,
} from '@cat/teaching-tools';
import type { FormatInputs, FormatKind } from './format-text';

const BUILDERS: {
  [K in FormatKind]: (input: FormatInputs[K], placement: FormatPlacement) => FormatBuildResult;
} = {
  table: buildTable,
  mindmap: buildMindMap,
  tree: buildTree,
  process: buildProcessFlow,
  cycle: buildCycle,
  timeline: buildTimeline,
  venn: buildVenn,
  tchart: buildTChart,
};

export interface CentredPlacement {
  readonly pageId: string;
  /** World point the format is centred on, such as the middle of the visible board. */
  readonly centre: Vec2;
  readonly newId: () => string;
}

/**
 * Lays out one insert format (A4-T10 builders) centred on `centre`. Builders are pure, so the
 * format is measured at the origin first and then laid out again in place.
 */
export function buildCentredFormat<K extends FormatKind>(
  kind: K,
  input: FormatInputs[K],
  { pageId, centre, newId }: CentredPlacement,
): FormatBuildResult {
  const build = BUILDERS[kind];
  const measured = build(input, { pageId, origin: { x: 0, y: 0 }, newId });
  if (!measured.ok) return measured;
  const { x, y, width, height } = measured.value.bounds;
  const origin = { x: centre.x - width / 2 - x, y: centre.y - height / 2 - y };
  return build(input, { pageId, origin, newId });
}
