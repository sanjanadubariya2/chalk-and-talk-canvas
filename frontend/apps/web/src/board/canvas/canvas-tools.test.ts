import { DEFAULT_TOOL_STYLE, LineTool, ShapeTool, TextTool } from '@cat/canvas-engine';
import { SHAPE_KINDS } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import { PICKER_SHAPES } from '../board-runtime';
import { STICKY_NOTE_FILL, createCanvasTools, styleForTool } from './canvas-tools';

describe('board canvas tools', () => {
  it('backs every tool id with the engine tool for it', () => {
    const toolFor = createCanvasTools();
    expect(toolFor('text', 6)).toBeInstanceOf(TextTool);
    expect(toolFor('arrow', 6)).toBeInstanceOf(LineTool);
    expect(toolFor('arrow', 6).id).toBe('arrow');
    expect(toolFor('line', 6).id).toBe('line');
    const note = toolFor('sticky-note', 6);
    expect(note).toBeInstanceOf(ShapeTool);
    expect((note as ShapeTool).shape).toBe('sticky-note');
    for (const shape of PICKER_SHAPES) {
      const tool = toolFor(`shape:${shape}`, 6);
      expect((tool as ShapeTool).shape, shape).toBe(shape);
      expect(toolFor(`shape:${shape}`, 6), shape).toBe(tool);
    }
  });

  it('keeps one regular-polygon tool per side count', () => {
    const toolFor = createCanvasTools();
    expect(toolFor('shape:polygon', 5)).toBe(toolFor('shape:polygon', 5));
    expect(toolFor('shape:polygon', 5)).not.toBe(toolFor('shape:polygon', 8));
  });

  it('offers every schema shape: the picker has all but the sticky note, which has its own tool', () => {
    expect([...PICKER_SHAPES, 'sticky-note'].sort()).toEqual([...SHAPE_KINDS].sort());
  });

  it('fills sticky notes, and leaves the other tools on the default style', () => {
    expect(styleForTool('sticky-note').shape).toEqual({
      stroke: null,
      fill: { color: STICKY_NOTE_FILL },
    });
    expect(styleForTool('shape:star')).toBe(DEFAULT_TOOL_STYLE);
    expect(styleForTool('text')).toBe(DEFAULT_TOOL_STYLE);
  });
});
