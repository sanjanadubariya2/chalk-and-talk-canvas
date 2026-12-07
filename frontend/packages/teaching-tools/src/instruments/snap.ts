import type { PageId, SnapProvider } from '@cat/canvas-engine';
import type { Vec2 } from '@cat/contracts';
import { nearestEdge, projectOntoEdge, type Edge } from '../geometry/set-square';
import { instrumentEdges, SNAP_CAPTURE_PX } from './edges';
import type { InstrumentStore } from './store';

/**
 * Snaps pen, line and shape gestures to the instruments' straight edges. A gesture that starts
 * within `SNAP_CAPTURE_PX` of an edge, alongside it, locks to that edge: every later point is
 * projected onto it (clamped to its ends), so the mark is straight. A gesture that starts
 * elsewhere is never pulled onto an edge (the engine stops asking once `start` returns null).
 */
export function createEdgeSnapProvider(store: InstrumentStore): SnapProvider {
  let locked: Edge | null = null;
  return {
    id: 'teaching-tools/instrument-edges',
    snap(point, info) {
      if (info.phase === 'start') {
        const edges = instrumentEdges(store.get(), info.pageId);
        const hit = nearestEdge(edges, point, SNAP_CAPTURE_PX / info.zoom);
        locked = hit ? (edges[hit.index] ?? null) : null;
        return hit ? hit.point : null;
      }
      return locked ? projectOntoEdge(locked, point).point : null;
    },
  };
}

/** Edge lock for one gesture of the instruments' own tools (the same rule as the provider). */
export function lockEdge(
  store: InstrumentStore,
  pageId: PageId,
  point: Vec2,
  zoom: number,
): Edge | null {
  const edges = instrumentEdges(store.get(), pageId);
  const hit = nearestEdge(edges, point, SNAP_CAPTURE_PX / zoom);
  return hit ? (edges[hit.index] ?? null) : null;
}
