import type { RouterAction } from '../input/input-router';
import type { Viewport } from '../viewport/viewport';
import type { Tool, ToolContext } from './tool';

/**
 * Connects InputRouter actions to the active tool and the viewport. It holds no DOM state.
 * The binding owns one controller per canvas view.
 */
export class ToolController {
  private tool: Tool;

  constructor(
    initial: Tool,
    private readonly ctx: ToolContext,
    private readonly setViewport: (vp: Viewport) => void,
  ) {
    this.tool = initial;
  }

  get active(): Tool {
    return this.tool;
  }

  setTool(next: Tool): void {
    if (next === this.tool) return;
    this.tool.onPointerCancel(this.ctx);
    this.tool.onDeactivate?.(this.ctx);
    this.ctx.engine.commands.history.seal();
    this.tool = next;
  }

  dispatch(actions: readonly RouterAction[]): void {
    for (const a of actions) {
      switch (a.type) {
        case 'tool-down':
          this.tool.onPointerDown(a.event, this.ctx);
          break;
        case 'tool-move':
          this.tool.onPointerMove(a.event, this.ctx);
          break;
        case 'tool-up':
          this.tool.onPointerUp(a.event, this.ctx);
          break;
        case 'tool-cancel':
          this.tool.onPointerCancel(this.ctx);
          break;
        case 'viewport':
          this.setViewport(a.viewport);
          break;
      }
    }
  }

  keyDown(key: string, mods: { shift: boolean; mod: boolean; alt: boolean }): boolean {
    // Undo/redo are global, not tool-specific.
    if (mods.mod && key.toLowerCase() === 'z') {
      this.tool.onPointerCancel(this.ctx);
      if (mods.shift) this.ctx.engine.commands.redo();
      else this.ctx.engine.commands.undo();
      return true;
    }
    if (mods.mod && key.toLowerCase() === 'y') {
      this.tool.onPointerCancel(this.ctx);
      this.ctx.engine.commands.redo();
      return true;
    }
    return this.tool.onKeyDown?.(key, mods, this.ctx) ?? false;
  }
}
