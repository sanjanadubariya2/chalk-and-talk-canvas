/**
 * The number-line editor (`openEditor`, CR-004): a form for the range, the marks, the labels, the
 * colour and the jumps. Each valid change is written at once; one editing session is one undo
 * step. Invalid input is reported next to its field and is not written.
 */
import type { CustomElement } from '@cat/canvas-engine';
import type { OverlayHost } from '@cat/canvas-engine/view';
import { field, numberInput, openPanel, parseTypedNumber, smallButton } from '../editing/panel';
import {
  NUMBER_LINE_LIMITS,
  validateNumberLineData,
  type NumberLineElementData,
  type NumberLineJumpData,
} from './element-data';
import { heightFor, unitFor } from './layout';

/** Colours offered for the line and the jumps (WCAG AA on white). */
export const NUMBER_LINE_COLOURS: readonly { readonly name: string; readonly value: string }[] = [
  { name: 'Charcoal', value: '#1F2937' },
  { name: 'Blue', value: '#1D4ED8' },
  { name: 'Red', value: '#B91C1C' },
  { name: 'Green', value: '#047857' },
  { name: 'Purple', value: '#6D28D9' },
];

function select(options: readonly { label: string; value: string }[], value: string) {
  const s = document.createElement('select');
  for (const o of options) {
    const opt = document.createElement('option');
    opt.value = o.value;
    opt.textContent = o.label;
    s.append(opt);
  }
  // A colour from another source still shows, as its code.
  if (!options.some((o) => o.value === value)) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    s.append(opt);
  }
  s.value = value;
  return s;
}

const MAX = NUMBER_LINE_LIMITS.maxAbsValue.toLocaleString('en-GB');

/** The validator's message in the form's words. */
export function friendly(message: string): string {
  if (message === 'must be a number > 0') return 'Enter a number more than 0';
  if (message.startsWith('must be a number')) {
    return message.includes('≤') ? `Enter a number between −${MAX} and ${MAX}` : 'Enter a number';
  }
  if (message === 'must be greater than min') return 'Must be more than From';
  if (message === 'must lie within [min, max]') return 'Must be between From and To';
  if (message.startsWith('too small for this range')) {
    return `Too small for this range: more than ${NUMBER_LINE_LIMITS.maxTicks} ticks`;
  }
  return message.charAt(0).toUpperCase() + message.slice(1);
}

const colourOptions = NUMBER_LINE_COLOURS.map((c) => ({ label: c.name, value: c.value }));

export function openNumberLineEditor(
  el: CustomElement<NumberLineElementData>,
  host: OverlayHost,
): () => void {
  const panel = openPanel(el, host, {
    label: 'Edit number line',
    title: 'Number line',
    heightPx: 540,
    undoLabel: 'Edit number line',
  });
  const start = el.data;

  const min = numberInput(start.min);
  const max = numberInput(start.max);
  const step = numberInput(start.majorStep);
  const subdivisions = select(
    Array.from({ length: NUMBER_LINE_LIMITS.maxSubdivisions + 1 }, (_, i) => ({
      label: i === 0 ? 'None' : String(i),
      value: String(i),
    })),
    String(start.subdivisions),
  );
  const labels = select(
    [
      { label: 'Decimals', value: 'decimal' },
      { label: 'Fractions', value: 'fraction' },
    ],
    start.labels,
  );
  const colour = select(colourOptions, start.color);

  const fields = {
    min: field('From', min),
    max: field('To', max),
    majorStep: field('Mark every', step),
    subdivisions: field('Small ticks between marks', subdivisions),
    labels: field('Labels', labels),
    color: field('Colour', colour),
  };
  const jumpsBox = document.createElement('div');
  Object.assign(jumpsBox.style, { display: 'grid', gap: '6px' });
  const jumpsHeading = document.createElement('h3');
  Object.assign(jumpsHeading.style, { margin: '4px 0 0', font: '600 15px system-ui, sans-serif' });
  jumpsHeading.textContent = 'Jumps';
  const jumpsError = document.createElement('p');
  Object.assign(jumpsError.style, { margin: '0', color: '#B91C1C', fontSize: '13px' });
  jumpsError.setAttribute('role', 'alert');
  const addJump = smallButton('Add jump', 'Add jump');

  interface JumpRow {
    from: HTMLInputElement;
    to: HTMLInputElement;
    colour: HTMLSelectElement;
    fromField: ReturnType<typeof field>;
    toField: ReturnType<typeof field>;
  }
  const rows: JumpRow[] = [];

  const read = (): unknown => {
    const num = (input: HTMLInputElement) => parseTypedNumber(input.value) ?? Number.NaN;
    const data = {
      min: num(min),
      max: num(max),
      majorStep: num(step),
      subdivisions: Number(subdivisions.value),
      labels: labels.value,
      color: colour.value,
      jumps: rows.map((r): NumberLineJumpData => ({
        from: num(r.from),
        to: num(r.to),
        color: r.colour.value,
      })),
    };
    return data;
  };

  const apply = () => {
    const result = validateNumberLineData(read());
    const errors = new Map<string, string>();
    if (!result.ok) {
      for (const i of result.error) if (!errors.has(i.path)) errors.set(i.path, i.message);
    }
    const message = (path: string): string | null => {
      const m = errors.get(path);
      return m === undefined ? null : friendly(m);
    };
    for (const [path, f] of Object.entries(fields)) f.setError(message(path));
    rows.forEach((r, i) => {
      r.fromField.setError(message(`jumps[${i}].from`));
      r.toField.setError(message(`jumps[${i}].to`));
    });
    jumpsError.textContent = errors.get('jumps') ?? '';
    if (!result.ok) return;
    const now = panel.current<NumberLineElementData>();
    if (!now) return;
    const unit = unitFor(now.height, now.data.jumps.length > 0);
    const height = Math.round(heightFor(unit, result.value.jumps.length > 0) * 100) / 100;
    panel.write({ data: result.value, height });
  };

  const addRow = (jump: NumberLineJumpData) => {
    const n = rows.length + 1;
    const from = numberInput(jump.from);
    const to = numberInput(jump.to);
    const c = select(colourOptions, jump.color);
    c.setAttribute('aria-label', `Jump ${n} colour`);
    const fromField = field(`Jump ${n} from`, from);
    const toField = field(`Jump ${n} to`, to);
    const remove = smallButton('Remove', `Remove jump ${n}`);
    const line = document.createElement('div');
    Object.assign(line.style, {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr auto auto',
      gap: '6px',
      alignItems: 'end',
    });
    Object.assign(c.style, { minHeight: '36px' });
    line.append(fromField.row, toField.row, c, remove);
    jumpsBox.append(line);
    const row: JumpRow = { from, to, colour: c, fromField, toField };
    rows.push(row);
    for (const input of [from, to, c]) input.addEventListener('change', apply);
    remove.addEventListener('click', () => {
      const i = rows.indexOf(row);
      if (i >= 0) rows.splice(i, 1);
      line.remove();
      apply();
      addJump.focus();
    });
  };
  start.jumps.forEach(addRow);

  addJump.addEventListener('click', () => {
    if (rows.length >= NUMBER_LINE_LIMITS.maxJumps) {
      jumpsError.textContent = `At most ${NUMBER_LINE_LIMITS.maxJumps} jumps`;
      return;
    }
    const lo = parseTypedNumber(min.value) ?? start.min;
    const hi = parseTypedNumber(max.value) ?? start.max;
    const by = parseTypedNumber(step.value) ?? start.majorStep;
    const to = Math.min(hi, lo + by);
    addRow({ from: lo, to, color: '#B91C1C' });
    apply();
    rows.at(-1)?.from.focus();
  });

  for (const control of [min, max, step, subdivisions, labels, colour]) {
    control.addEventListener('change', apply);
  }
  panel.body.append(
    ...Object.values(fields).map((f) => f.row),
    jumpsHeading,
    jumpsBox,
    jumpsError,
    addJump,
  );
  return () => panel.close();
}
