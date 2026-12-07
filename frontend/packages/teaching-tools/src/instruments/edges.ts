import type { Vec2 } from '@cat/contracts';
import { protractorPointAt } from '../geometry/protractor';
import { rulerEnd } from '../geometry/ruler';
import { setSquareEdges, type Edge } from '../geometry/set-square';
import type { PageId } from '@cat/canvas-engine';
import type { InstrumentsState } from './store';

/**
 * The straight edges that pen, line and shape gestures snap to, on one page: the ruler's
 * measuring edge, the protractor's baseline and the set square's three sides.
 */
export function instrumentEdges(state: InstrumentsState, pageId: PageId): Edge[] {
  const edges: Edge[] = [];
  const { ruler, protractor, setSquare } = state;
  if (ruler.pageId === pageId) edges.push({ a: ruler.pose.origin, b: rulerEnd(ruler.pose) });
  if (protractor.pageId === pageId) {
    const p = protractor.pose;
    edges.push({ a: protractorPointAt(p, 180), b: protractorPointAt(p, 0) });
  }
  if (setSquare.pageId === pageId) edges.push(...setSquareEdges(setSquare.pose));
  return edges;
}

/** Screen pixels within which a gesture start snaps to an edge. */
export const SNAP_CAPTURE_PX = 16;

export type { Edge, Vec2 };
