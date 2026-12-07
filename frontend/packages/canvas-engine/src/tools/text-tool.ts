import type { EngineCommands } from '../commands/commands';
import type { CanvasPointerEvent } from '../input/pointer';
import { round2, type Vec2 } from '../math/geometry';
import type { ElementId, PageId, RichText, TextElement, TextRun } from '../model/types';
import { indicesOnTop } from '../ordering/fractional-order';
import { worldTolerance, type Tool, type ToolContext, type ToolStyle } from './tool';
import { must } from '../util/must';

/**
 * Text tool. Text EDITING happens in a DOM overlay owned by the binding (A2-T3: "text (DOM
 * overlay editor)"), so this tool only decides what to edit:
 *  - click on an existing unlocked text element: edit it
 *  - click elsewhere: create a new text element at that point
 * The overlay then calls `commitTextEdit`. Empty text is never stored.
 */
export class TextTool implements Tool {
  readonly id = 'text';
  private down: { pointerId: number; world: Vec2 } | null = null;

  onPointerDown(e: CanvasPointerEvent): void {
    this.down = { pointerId: e.pointerId, world: e.world };
  }

  onPointerMove(): void {
    // A text tap does not track movement; the edit opens on pointer up.
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (!this.down || this.down.pointerId !== e.pointerId) return;
    const p = this.down.world;
    this.down = null;
    const hit = ctx.engine.elementAt(
      ctx.pageId,
      p,
      worldTolerance(ctx, ctx.hitSlopPx ?? 6),
      (el) => el.type === 'text',
    );
    if (hit && hit.type === 'text') ctx.requestTextEdit?.({ mode: 'edit', element: hit });
    else
      ctx.requestTextEdit?.({
        mode: 'create',
        pageId: ctx.pageId,
        position: p,
        style: ctx.style.text,
      });
  }

  onPointerCancel(): void {
    this.down = null;
  }
}

export function plainTextToRichText(s: string): RichText {
  return {
    paragraphs: s.split(/\r?\n/).map((line) => ({ runs: line.length > 0 ? [{ text: line }] : [] })),
  };
}

export function richTextToPlainText(t: RichText): string {
  return t.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
}

type RunStyle = Pick<TextRun, 'bold' | 'italic' | 'underline'>;
interface StyledChar {
  ch: string;
  style: RunStyle;
}

const styleOf = (r: TextRun): RunStyle => ({
  ...(r.bold ? { bold: true } : {}),
  ...(r.italic ? { italic: true } : {}),
  ...(r.underline ? { underline: true } : {}),
});

const sameStyle = (a: RunStyle, b: RunStyle): boolean =>
  !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline;

/**
 * The result of editing `original` as plain text into `next` (the text editor overlay is a plain
 * `<textarea>`). Formatting survives where the text did not change: the unchanged prefix and
 * suffix keep their run styles, and inserted characters take the style of the character before
 * them (or after them, at the start). Code points are kept whole.
 */
export function editRichText(original: RichText, next: string): RichText {
  // One entry per code point of the plain text; paragraph breaks are '\n' with no style.
  const before: StyledChar[] = [];
  original.paragraphs.forEach((p, i) => {
    if (i > 0) before.push({ ch: '\n', style: {} });
    for (const r of p.runs) for (const ch of r.text) before.push({ ch, style: styleOf(r) });
  });
  const after = [...next.replace(/\r\n?/gu, '\n')];
  let start = 0;
  while (start < before.length && start < after.length && before[start]?.ch === after[start]) {
    start++;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end]?.ch === after[after.length - 1 - end]
  ) {
    end++;
  }
  const tail = before.slice(before.length - end);
  const styled: StyledChar[] = [];
  after.forEach((ch, i) => {
    let style: RunStyle;
    if (i < start) style = must(before[i]).style;
    else if (i >= after.length - end) style = must(tail[i - (after.length - end)]).style;
    else {
      // Inserted: continue the style of the text it follows (paragraph breaks have none).
      const prev = styled.findLast((c) => c.ch !== '\n');
      const following = tail.find((c) => c.ch !== '\n');
      style = prev?.style ?? following?.style ?? before.find((c) => c.ch !== '\n')?.style ?? {};
    }
    styled.push({ ch, style });
  });
  const paragraphs: RichText['paragraphs'] = [{ runs: [] }];
  for (const { ch, style } of styled) {
    if (ch === '\n') {
      paragraphs.push({ runs: [] });
      continue;
    }
    const runs = must(paragraphs[paragraphs.length - 1]).runs;
    const last = runs[runs.length - 1];
    if (last && sameStyle(styleOf(last), style))
      runs[runs.length - 1] = { ...last, text: last.text + ch };
    else runs.push({ text: ch, ...style });
  }
  return { paragraphs };
}

export function isRichTextEmpty(t: RichText): boolean {
  return t.paragraphs.every((p) => p.runs.every((r) => r.text.trim().length === 0));
}

export type TextCommit =
  | {
      mode: 'create';
      id: ElementId;
      pageId: PageId;
      position: Vec2;
      style: ToolStyle['text'];
      text: RichText;
      width?: number | null;
    }
  | { mode: 'edit'; id: ElementId; text: RichText };

/**
 * Apply the result of a text editing session. Create with empty text: nothing. Edit to empty
 * text: the element is deleted. Returns the id of the stored element, or null.
 */
export function commitTextEdit(commands: EngineCommands, commit: TextCommit): ElementId | null {
  const empty = isRichTextEmpty(commit.text);
  if (commit.mode === 'edit') {
    if (!commands.doc.elements[commit.id]) return null;
    if (empty) {
      commands.deleteElements([commit.id], { label: 'Delete text' });
      return null;
    }
    commands.updateElements([{ id: commit.id, changes: { text: commit.text } }], {
      label: 'Edit text',
    });
    return commit.id;
  }
  if (empty) return null;
  const [index] = indicesOnTop(commands.doc.elements, commit.pageId, 1);
  const el: TextElement = {
    id: commit.id,
    type: 'text',
    pageId: commit.pageId,
    index: must(index),
    x: round2(commit.position.x),
    y: round2(commit.position.y),
    rotation: 0,
    opacity: 1,
    locked: false,
    text: commit.text,
    width: commit.width ?? null,
    fontFamily: commit.style.fontFamily,
    fontSize: commit.style.fontSize,
    color: commit.style.color,
    align: 'left',
  };
  commands.insertElements([el], { label: 'Add text' });
  return el.id;
}
