/**
 * The maths editor (`openEditor`, A4-T5): the LaTeX source, the font size and the colour. Each
 * valid change is written at once; one editing session is one undo step. The box is resized to
 * the new formula at the element's current scale, keeping its top-left corner. The source is
 * plain text in a `<textarea>`; it is parsed by the package's own parser and never rendered as
 * HTML. A polite live region reads the formula back in words.
 */
import type { CustomElement } from '@cat/canvas-engine';
import type { OverlayHost } from '@cat/canvas-engine/view';
import { colourSelect, field, numberInput, openPanel, parseTypedNumber } from '../editing/panel';
import { MATH_FONT_SIZE, MathDataSchema, describeMath, type MathData } from './data';
import { mathLayout } from './element';
import { MATH_LIMITS } from './parse';

/** Colours offered for formulas (WCAG AA on white). */
export const MATH_COLOURS: readonly { readonly name: string; readonly value: string }[] = [
  { name: 'Black', value: '#111827' },
  { name: 'Blue', value: '#1D4ED8' },
  { name: 'Red', value: '#B91C1C' },
  { name: 'Green', value: '#047857' },
  { name: 'Purple', value: '#6D28D9' },
];

const r2 = (v: number) => Math.round(v * 100) / 100;

/** The schema's message in the form's words. */
export function mathFieldMessage(key: string, message: string): string {
  if (key === 'fontSize') return `Enter a size from ${MATH_FONT_SIZE.min} to ${MATH_FONT_SIZE.max}`;
  if (key === 'latex' && (message.startsWith('Too small') || message.startsWith('Too big'))) {
    return message.startsWith('Too small')
      ? 'Enter a formula'
      : `At most ${MATH_LIMITS.maxLength} characters`;
  }
  return message;
}

export function openMathEditor(el: CustomElement<MathData>, host: OverlayHost): () => void {
  const panel = openPanel(el, host, {
    label: 'Edit formula',
    title: 'Formula',
    heightPx: 400,
    undoLabel: 'Edit formula',
  });
  const start = el.data;

  const source = document.createElement('textarea');
  source.value = start.latex;
  source.rows = 4;
  source.spellcheck = false;
  source.maxLength = MATH_LIMITS.maxLength;
  Object.assign(source.style, { fontFamily: 'ui-monospace, monospace', resize: 'vertical' });
  const size = numberInput(start.fontSize);
  const colour = colourSelect(MATH_COLOURS, start.color);
  const fields = {
    latex: field('LaTeX', source),
    fontSize: field('Size', size),
    color: field('Colour', colour),
  };
  const reading = document.createElement('p');
  reading.setAttribute('aria-live', 'polite');
  Object.assign(reading.style, { margin: '0', color: '#334155', fontSize: '13px' });
  reading.textContent = describeMath(start);

  const apply = () => {
    const draft = {
      latex: source.value,
      fontSize: parseTypedNumber(size.value) ?? Number.NaN,
      color: colour.value,
    };
    const result = MathDataSchema.safeParse(draft);
    const errors = new Map<string, string>();
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = issue.path.map(String).join('.');
        if (!errors.has(key)) errors.set(key, mathFieldMessage(key, issue.message));
      }
    }
    for (const [key, f] of Object.entries(fields)) f.setError(errors.get(key) ?? null);
    if (!result.success) return;
    const now = panel.current<MathData>();
    const before = now ? mathLayout(now.data) : null;
    const after = mathLayout(result.data);
    if (!now || !after) return;
    // Keep the element's current scale: a formula the teacher enlarged stays enlarged.
    const k = before && before.width > 0 ? now.width / before.width : 1;
    panel.write({
      data: result.data,
      width: r2(Math.max(1, after.width * k)),
      height: r2(Math.max(1, after.height * k)),
    });
    reading.textContent = describeMath(result.data);
  };

  // The formula is redrawn as it is typed; each input is part of the session's one undo step.
  source.addEventListener('input', apply);
  size.addEventListener('change', apply);
  colour.addEventListener('change', apply);
  panel.body.append(fields.latex.row, reading, fields.fontSize.row, fields.color.row);
  return () => panel.close();
}
