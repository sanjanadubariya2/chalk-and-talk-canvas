/**
 * A form panel for a custom element's `openEditor` (plugin-api.md §8). The panel is an
 * interactive world layer anchored under the element. It keeps a constant size on screen
 * whatever the zoom, and follows the element when it moves.
 *
 * Edits are written with `updateElements` under one coalesce key per editing session, so a whole
 * session is one undo step. Esc is left to the canvas, which closes the editor and takes focus
 * back. DOM is built with `createElement` and `textContent` only (plugin-api.md §1.6).
 */
import type { CustomElement, ElementUpdate } from '@cat/canvas-engine';
import type { OverlayHost } from '@cat/canvas-engine/view';

/** Panel size in CSS pixels. */
export const PANEL_WIDTH_PX = 360;
const GAP_PX = 12;

let sessions = 0;
let fieldIds = 0;

export interface Panel {
  /** The panel body: put the form here. */
  readonly body: HTMLElement;
  /** Writes one update to the element; all writes of a session are one undo step. */
  write(changes: ElementUpdate['changes']): void;
  /** The element as it is now in the document, or null when it was deleted. */
  current<D>(): CustomElement<D> | null;
  /** Closes the panel (also called by the canvas on Esc, deselection or deletion). */
  close(): void;
  /** Called after the panel closes, once. */
  onClose(listener: () => void): void;
}

export interface PanelOptions {
  /** Accessible name of the panel, such as "Edit number line". */
  readonly label: string;
  /** Visible heading. */
  readonly title: string;
  /** Panel height in CSS pixels. */
  readonly heightPx: number;
  /** Undo label, such as "Edit number line". */
  readonly undoLabel: string;
}

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: Partial<CSSStyleDeclaration> = {},
  text?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Opens a form panel for `el` in `host`. */
export function openPanel(el: CustomElement, host: OverlayHost, options: PanelOptions): Panel {
  const engine = host.engine;
  const coalesceKey = `teaching-tools-edit:${el.id}:${++sessions}`;
  let closed = false;
  const closeListeners: (() => void)[] = [];

  const boxFor = (target: { x: number; y: number; height: number }) => {
    const zoom = host.viewport().zoom || 1;
    return {
      x: target.x,
      y: target.y + target.height + GAP_PX / zoom,
      width: PANEL_WIDTH_PX / zoom,
      height: options.heightPx / zoom,
    };
  };

  const layer = host.createWorldLayer({
    box: boxFor(el),
    interactive: true,
    label: options.label,
    sizing: 'resize',
  });

  const root = element('div', {
    position: 'absolute',
    inset: '0',
    boxSizing: 'border-box',
    overflow: 'auto',
    padding: '12px',
    font: '14px system-ui, sans-serif',
    color: '#0F172A',
    background: '#FFFFFF',
    border: '1px solid #475569',
    borderRadius: '8px',
    boxShadow: '0 4px 16px rgba(15, 23, 42, 0.2)',
  });
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', options.label);
  const heading = element(
    'h2',
    { margin: '0 0 8px', font: '600 16px system-ui, sans-serif' },
    options.title,
  );
  const body = element('div', { display: 'grid', gap: '8px' });
  const done = element(
    'button',
    {
      marginTop: '8px',
      minHeight: '44px',
      minWidth: '88px',
      font: '600 14px system-ui, sans-serif',
      color: '#FFFFFF',
      background: '#1D4ED8',
      border: 'none',
      borderRadius: '8px',
      cursor: 'pointer',
    },
    'Done',
  );
  done.type = 'button';
  root.append(heading, body, done);
  layer.element.append(root);

  const current = <D>(): CustomElement<D> | null => {
    const now = engine.doc.elements[el.id];
    return now?.type === 'custom' ? (now as CustomElement<D>) : null;
  };

  const follow = () => {
    const now = current();
    if (now) layer.update({ box: boxFor(now) });
  };
  const stopViewport = host.onViewportChange(follow);
  const stopDoc = engine.store.subscribe((_doc, changes) => {
    if (changes.elements.has(el.id)) follow();
  });

  const panel: Panel = {
    body,
    write(changes) {
      if (closed || !current()) return;
      engine.commands.updateElements([{ id: el.id, changes }], {
        label: options.undoLabel,
        coalesceKey,
      });
    },
    current,
    close() {
      if (closed) return;
      closed = true;
      stopViewport();
      stopDoc();
      layer.destroy();
      for (const l of closeListeners.splice(0)) l();
    },
    onClose(listener) {
      closeListeners.push(listener);
    },
  };
  done.addEventListener('click', () => {
    panel.close();
    host.focusCanvas();
  });
  queueMicrotask(() => {
    if (closed) return;
    const first = body.querySelector<HTMLElement>('input, select, button');
    (first ?? done).focus({ preventScroll: true });
  });
  return panel;
}

/** A labelled field: `<label>` text with the control inside, and an error line under it. */
export function field(
  labelText: string,
  control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
): { row: HTMLElement; setError(message: string | null): void } {
  const row = element('div', { display: 'grid', gap: '2px' });
  const label = element('label', { display: 'grid', gap: '2px' });
  const caption = element('span', { fontWeight: '600' }, labelText);
  Object.assign(control.style, {
    minHeight: '36px',
    font: '14px system-ui, sans-serif',
    padding: '4px 6px',
    border: '1px solid #475569',
    borderRadius: '6px',
  });
  label.append(caption, control);
  const error = element('span', { color: '#B91C1C', fontSize: '13px' });
  error.id = `cat-tt-field-error-${++fieldIds}`;
  error.hidden = true;
  row.append(label, error);
  return {
    row,
    setError(message) {
      error.textContent = message ?? '';
      error.hidden = message === null;
      if (message === null) control.removeAttribute('aria-invalid');
      else control.setAttribute('aria-invalid', 'true');
      if (message === null) control.removeAttribute('aria-describedby');
      else control.setAttribute('aria-describedby', error.id);
    },
  };
}

/** A checkbox with its label to the right, at least 44 px tall. */
export function checkbox(
  labelText: string,
  checked: boolean,
): {
  row: HTMLElement;
  input: HTMLInputElement;
} {
  const label = element('label', {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    minHeight: '44px',
    fontWeight: '600',
  });
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  Object.assign(input.style, { width: '20px', height: '20px' });
  label.append(input, element('span', {}, labelText));
  return { row: label, input };
}

/** A colour `<select>` from a named palette; a colour from elsewhere still shows, as its code. */
export function colourSelect(
  palette: readonly { readonly name: string; readonly value: string }[],
  value: string,
): HTMLSelectElement {
  const s = document.createElement('select');
  const options = palette.some((c) => c.value === value)
    ? palette
    : [...palette, { name: value, value }];
  for (const c of options) {
    const opt = document.createElement('option');
    opt.value = c.value;
    opt.textContent = c.name;
    s.append(opt);
  }
  s.value = value;
  return s;
}

/** A number `<input>` (text with decimal keypad, so "−" and partial input are allowed). */
export function numberInput(value: number): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = String(value);
  return input;
}

/** Parses a typed number; accepts the Unicode minus. Null when it is not a finite number. */
export function parseTypedNumber(text: string): number | null {
  const t = text.trim().replace(/−/g, '-');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** A small text button with an accessible name, at least 44 px tall. */
export function smallButton(text: string, label: string): HTMLButtonElement {
  const b = element(
    'button',
    {
      minHeight: '44px',
      minWidth: '44px',
      padding: '0 10px',
      font: '600 14px system-ui, sans-serif',
      color: '#0F172A',
      background: '#F1F5F9',
      border: '1px solid #475569',
      borderRadius: '8px',
      cursor: 'pointer',
    },
    text,
  );
  b.type = 'button';
  b.setAttribute('aria-label', label);
  return b;
}
