import {
  DEFAULT_TOOL_STYLE,
  EraserTool,
  LineTool,
  PenTool,
  SelectTool,
  ShapeTool,
  TextTool,
  type Tool,
  type ToolStyle,
} from '@cat/canvas-engine';
import type { CanvasToolId, PickerShape } from '../board-runtime';

/** Paper-yellow note with no outline: what teachers expect a sticky note to look like. */
export const STICKY_NOTE_FILL = '#FFE58F';

/**
 * The engine tools behind the board's tool ids. Fixed tools are made once; shape tools are made
 * on first use and kept, one per shape (and per side count for regular polygons).
 */
export function createCanvasTools(): (id: CanvasToolId, polygonSides: number) => Tool {
  const fixed: Record<Exclude<CanvasToolId, `shape:${string}`>, Tool> = {
    select: new SelectTool(),
    pen: new PenTool('pen'),
    highlighter: new PenTool('highlighter'),
    eraser: new EraserTool(),
    line: new LineTool(),
    arrow: new LineTool('arrow'),
    text: new TextTool(),
    'sticky-note': new ShapeTool('sticky-note'),
  };
  const shapes = new Map<string, Tool>();
  return (id, polygonSides) => {
    if (!id.startsWith('shape:')) return fixed[id as keyof typeof fixed];
    const shape = id.slice('shape:'.length) as PickerShape;
    const key = shape === 'polygon' ? `polygon:${polygonSides}` : shape;
    let tool = shapes.get(key);
    if (!tool) {
      tool = shape === 'polygon' ? new ShapeTool('polygon', polygonSides) : new ShapeTool(shape);
      shapes.set(key, tool);
    }
    return tool;
  };
}

const STICKY_STYLE: ToolStyle = {
  ...DEFAULT_TOOL_STYLE,
  shape: { stroke: null, fill: { color: STICKY_NOTE_FILL } },
};

/** The tool style for a tool: sticky notes are filled; everything else uses the defaults. */
export function styleForTool(id: CanvasToolId): ToolStyle {
  return id === 'sticky-note' ? STICKY_STYLE : DEFAULT_TOOL_STYLE;
}
