/**
 * The function-graph editor (`openEditor`, A4-T3): the expressions with their colours, the x and
 * y windows and the grid switch. Each valid change is written at once; one editing session is one
 * undo step. Invalid input is reported next to its field and is not written. Expressions are
 * plain text in `<input>` values and are checked by the package's own parser.
 */
import type { CustomElement } from '@cat/canvas-engine';
import type { OverlayHost } from '@cat/canvas-engine/view';
import {
  checkbox,
  colourSelect,
  field,
  numberInput,
  openPanel,
  parseTypedNumber,
  smallButton,
} from '../editing/panel';
import { GRAPH_EXPRESSION_LIMITS, stripYEquals } from './compile';
import {
  FUNCTION_GRAPH_LIMITS,
  FunctionGraphDataSchema,
  GRAPH_COLORS,
  type FunctionGraphData,
} from './data';

const COLOUR_NAMES = ['Blue', 'Red', 'Green', 'Purple', 'Orange', 'Teal'];
/** The curve colours with names for the colour menus. */
export const GRAPH_COLOUR_OPTIONS = GRAPH_COLORS.map((value, i) => ({
  name: COLOUR_NAMES[i] ?? value,
  value,
}));

/** A Zod issue path as a key: `['expressions', 0, 'expr']` → `expressions.0.expr`. */
const keyOf = (path: readonly PropertyKey[]) => path.map(String).join('.');

/** The schema's message in the form's words. */
export function graphFieldMessage(key: string, message: string): string {
  if (/^[xy]Range\.(min|max)$/.test(key) || /^[xy]Range$/.test(key)) {
    if (message.startsWith('max must be at least')) {
      return `Must be at least ${FUNCTION_GRAPH_LIMITS.minSpan} more than From`;
    }
    const max = FUNCTION_GRAPH_LIMITS.maxAbsBound.toLocaleString('en-GB');
    return `Enter a number between −${max} and ${max}`;
  }
  if (/^expressions\.\d+\.expr$/.test(key)) {
    return message.startsWith('Too small') || message.startsWith('String must')
      ? 'Enter an expression in x'
      : message;
  }
  return message;
}

export function openFunctionGraphEditor(
  el: CustomElement<FunctionGraphData>,
  host: OverlayHost,
): () => void {
  const panel = openPanel(el, host, {
    label: 'Edit graph',
    title: 'Graph',
    heightPx: 560,
    undoLabel: 'Edit graph',
  });
  const start = el.data;

  // ---- Curves --------------------------------------------------------------------------------
  interface Row {
    expr: HTMLInputElement;
    colour: HTMLSelectElement;
    exprField: ReturnType<typeof field>;
    line: HTMLElement;
    remove: HTMLButtonElement;
  }
  const rows: Row[] = [];
  const curvesHeading = document.createElement('h3');
  Object.assign(curvesHeading.style, { margin: '0', font: '600 15px system-ui, sans-serif' });
  curvesHeading.textContent = 'Curves';
  const curves = document.createElement('div');
  Object.assign(curves.style, { display: 'grid', gap: '6px' });
  const addCurve = smallButton('Add curve', 'Add curve');

  const relabel = () => {
    rows.forEach((r, i) => {
      const caption = r.exprField.row.querySelector('label span');
      if (caption) caption.textContent = `Curve ${i + 1}: y =`;
      r.colour.setAttribute('aria-label', `Curve ${i + 1} colour`);
      r.remove.setAttribute('aria-label', `Remove curve ${i + 1}`);
      // At least one curve stays.
      r.remove.disabled = rows.length <= FUNCTION_GRAPH_LIMITS.minExpressions;
    });
    addCurve.disabled = rows.length >= FUNCTION_GRAPH_LIMITS.maxExpressions;
  };

  const addRow = (expr: string, colourValue: string) => {
    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = GRAPH_EXPRESSION_LIMITS.maxLength;
    input.value = stripYEquals(expr).trim();
    input.style.fontFamily = 'ui-monospace, monospace';
    const colour = colourSelect(GRAPH_COLOUR_OPTIONS, colourValue);
    Object.assign(colour.style, { minHeight: '36px' });
    const exprField = field('Curve: y =', input);
    const remove = smallButton('Remove', 'Remove curve');
    const line = document.createElement('div');
    Object.assign(line.style, {
      display: 'grid',
      gridTemplateColumns: '1fr auto auto',
      gap: '6px',
      alignItems: 'end',
    });
    line.append(exprField.row, colour, remove);
    curves.append(line);
    const row: Row = { expr: input, colour, exprField, line, remove };
    rows.push(row);
    input.addEventListener('change', apply);
    colour.addEventListener('change', apply);
    remove.addEventListener('click', () => {
      if (rows.length <= FUNCTION_GRAPH_LIMITS.minExpressions) return;
      rows.splice(rows.indexOf(row), 1);
      line.remove();
      relabel();
      apply();
      addCurve.focus();
    });
    relabel();
  };

  // ---- Window and grid -----------------------------------------------------------------------
  const xMin = numberInput(start.xRange.min);
  const xMax = numberInput(start.xRange.max);
  const yMin = numberInput(start.yRange.min);
  const yMax = numberInput(start.yRange.max);
  const fields = {
    'xRange.min': field('x from', xMin),
    'xRange.max': field('x to', xMax),
    'yRange.min': field('y from', yMin),
    'yRange.max': field('y to', yMax),
  };
  const grid = checkbox('Show grid', start.showGrid);
  const pair = (a: HTMLElement, b: HTMLElement) => {
    const box = document.createElement('div');
    Object.assign(box.style, { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' });
    box.append(a, b);
    return box;
  };

  // ---- Writing -------------------------------------------------------------------------------
  const num = (input: HTMLInputElement) => parseTypedNumber(input.value) ?? Number.NaN;
  function apply(): void {
    const draft = {
      expressions: rows.map((r) => ({ expr: r.expr.value.trim(), color: r.colour.value })),
      xRange: { min: num(xMin), max: num(xMax) },
      yRange: { min: num(yMin), max: num(yMax) },
      showGrid: grid.input.checked,
    };
    const result = FunctionGraphDataSchema.safeParse(draft);
    const errors = new Map<string, string>();
    if (!result.success) {
      for (const issue of result.error.issues) {
        let key = keyOf(issue.path);
        // The span rule is reported on the range; show it on "to".
        if (/^[xy]Range$/.test(key)) key = `${key}.max`;
        if (!errors.has(key)) errors.set(key, graphFieldMessage(key, issue.message));
      }
    }
    for (const [key, f] of Object.entries(fields)) f.setError(errors.get(key) ?? null);
    rows.forEach((r, i) => r.exprField.setError(errors.get(`expressions.${i}.expr`) ?? null));
    if (result.success) panel.write({ data: result.data });
  }

  addCurve.addEventListener('click', () => {
    if (rows.length >= FUNCTION_GRAPH_LIMITS.maxExpressions) return;
    const used = new Set(rows.map((r) => r.colour.value));
    const colour = GRAPH_COLORS.find((c) => !used.has(c)) ?? GRAPH_COLORS[0] ?? '#1D4ED8';
    addRow('x', colour);
    apply();
    rows.at(-1)?.expr.focus();
  });
  for (const input of [xMin, xMax, yMin, yMax, grid.input]) input.addEventListener('change', apply);

  start.expressions.forEach((e) => addRow(e.expr, e.color));
  panel.body.append(
    curvesHeading,
    curves,
    addCurve,
    pair(fields['xRange.min'].row, fields['xRange.max'].row),
    pair(fields['yRange.min'].row, fields['yRange.max'].row),
    grid.row,
  );
  return () => panel.close();
}
