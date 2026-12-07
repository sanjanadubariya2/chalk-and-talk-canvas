import { localBox } from '../../geometry/element-geometry';
import type { Box } from '../../math/geometry';
import type { ElementId, TextElement } from '../../model/types';
import {
  commitTextEdit,
  editRichText,
  plainTextToRichText,
  richTextToPlainText,
} from '../../tools/text-tool';
import type { TextEditRequest } from '../../tools/tool';
import type { OverlayHost } from '../plugins/plugin-api';
import { cssFont, LINE_HEIGHT, resolveFontStack, type FontStackResolver } from '../text-layout';

export interface TextEditorOptions {
  /** Hide the element being edited on the canvas while the editor shows it (`Renderer.setHidden`). */
  setHidden?(ids: ReadonlySet<ElementId>): void;
  /** Called once when the editor closes, after any commit. */
  onClose?(): void;
  /** The app's font stacks (A2-T6), so the editor shows the element's handwriting font. */
  fontStack?: FontStackResolver;
}

/** Selection blue, as the canvas draws it. */
const EDITOR_OUTLINE = '#2563EB';

/**
 * The core text editor overlay (A2-T3, plugin-api.md §8 "Editors"). A `<textarea>` in an
 * interactive world layer over the text element, styled like the canvas text (font stack, size,
 * colour, alignment, line height), so it follows pan and zoom. Text goes in and out through the
 * textarea's `value` only (plain text, untrusted-content rule §1.6); `editRichText` keeps the
 * existing run formatting where the text did not change.
 *
 * Esc, Mod+Enter and leaving the field commit. Creating with empty text stores nothing, and
 * editing to empty text deletes the element (`commitTextEdit`); each commit is one undo step.
 * Returns a function that commits and closes the editor (idempotent).
 */
export function openTextEditor(
  host: OverlayHost,
  request: TextEditRequest,
  options: TextEditorOptions = {},
): () => void {
  const { engine } = host;
  const original = request.mode === 'edit' ? request.element : null;
  const base: TextElement =
    original ??
    ({
      id: '',
      type: 'text',
      pageId: request.mode === 'create' ? request.pageId : '',
      index: 'a0',
      x: request.mode === 'create' ? request.position.x : 0,
      y: request.mode === 'create' ? request.position.y : 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      text: { paragraphs: [{ runs: [] }] },
      width: null,
      fontFamily: request.mode === 'create' ? request.style.fontFamily : 'sans',
      fontSize: request.mode === 'create' ? request.style.fontSize : 24,
      color: request.mode === 'create' ? request.style.color : '#1E1E1E',
      align: 'left',
    } satisfies TextElement);
  const initial = original ? richTextToPlainText(original.text) : '';

  const boxFor = (value: string): Box => {
    const el: TextElement = { ...base, text: plainTextToRichText(value || ' ') };
    const b = localBox(el, engine.geometry) ?? { x: base.x, y: base.y, width: 0, height: 0 };
    // Room for the caret after the last character on auto-width text.
    const width = base.width ?? b.width + base.fontSize;
    return { x: base.x, y: base.y, width, height: Math.max(b.height, base.fontSize * LINE_HEIGHT) };
  };

  const layer = host.createWorldLayer({
    box: boxFor(initial),
    rotation: base.rotation,
    interactive: true,
    label: original ? 'Edit text' : 'New text',
  });
  const doc = layer.element.ownerDocument;
  const area = doc.createElement('textarea');
  area.value = initial;
  area.setAttribute('aria-label', 'Text');
  area.spellcheck = true;
  area.wrap = base.width === null ? 'off' : 'soft';
  const s = area.style;
  s.display = 'block';
  s.width = '100%';
  s.height = '100%';
  s.margin = '0';
  s.padding = '0';
  s.border = '0';
  s.background = 'transparent';
  s.resize = 'none';
  s.overflow = 'hidden';
  s.font = cssFont(
    base.fontFamily,
    base.fontSize,
    {},
    resolveFontStack(options.fontStack, base.fontFamily, base.handwritingStyle),
  );
  s.lineHeight = String(LINE_HEIGHT);
  s.color = base.color;
  s.caretColor = base.color;
  s.textAlign = base.align;
  s.whiteSpace = base.width === null ? 'pre' : 'pre-wrap';
  s.outline = `1px dashed ${EDITOR_OUTLINE}`;
  s.opacity = String(base.opacity);
  layer.element.appendChild(area);

  if (original) options.setHidden?.(new Set([original.id]));

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    area.removeEventListener('blur', onBlur);
    const value = area.value;
    try {
      if (original) {
        if (value !== initial && engine.doc.elements[original.id]) {
          commitTextEdit(engine.commands, {
            mode: 'edit',
            id: original.id,
            text: editRichText(original.text, value),
          });
        }
      } else if (request.mode === 'create') {
        const id = commitTextEdit(engine.commands, {
          mode: 'create',
          id: engine.newId(),
          pageId: request.pageId,
          position: request.position,
          style: request.style,
          text: plainTextToRichText(value),
        });
        if (id) engine.selection.set([id]);
      }
    } catch (err) {
      // The edit could not be stored (for example a limit): report it, never lose the canvas.
      globalThis.reportError?.(err);
    } finally {
      if (original) options.setHidden?.(new Set());
      layer.destroy();
      options.onClose?.();
    }
  };
  const onBlur = () => close();
  area.addEventListener('blur', onBlur);
  area.addEventListener('input', () => layer.update({ box: boxFor(area.value) }));
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      close();
      host.focusCanvas();
    }
  });
  area.focus({ preventScroll: true });
  area.setSelectionRange(area.value.length, area.value.length);
  return close;
}
