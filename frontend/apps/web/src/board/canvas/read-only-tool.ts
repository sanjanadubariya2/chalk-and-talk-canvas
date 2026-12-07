import type { Tool } from '@cat/canvas-engine';

/**
 * The viewer's tool (A1-T7): pointer input changes nothing, so a shared board can be looked at
 * (pan and zoom stay with the canvas controller) but never edited.
 */
export const READ_ONLY_TOOL: Tool = {
  id: 'read-only',
  onPointerDown: () => undefined,
  onPointerMove: () => undefined,
  onPointerUp: () => undefined,
  onPointerCancel: () => undefined,
};
