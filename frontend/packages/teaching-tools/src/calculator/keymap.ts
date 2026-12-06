import type { BasicAction } from './basic';
import type { ScientificAction } from './scientific';

/** The subset of `KeyboardEvent` the mapping needs; keeps this module DOM-free. */
export interface KeyInput {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
}

/**
 * Returns null for keys the calculator does not handle, including Tab and any
 * Ctrl/Meta/Alt chord, so focus navigation and browser shortcuts keep working.
 * Widgets should `preventDefault()` only when a non-null action is returned.
 */
const isChord = (k: KeyInput): boolean => Boolean(k.ctrlKey || k.metaKey || k.altKey);

/**
 * Normalise keys from Arabic and Persian keyboard layouts: Arabic-Indic digits
 * (U+0660–0669), Extended Arabic-Indic digits (U+06F0–06F9) and the Arabic
 * decimal separator (U+066B) map to ASCII. The display still uses ASCII digits;
 * localised digit display is a widget concern (accessibility.md §5).
 */
export function normalizeKey(key: string): string {
  if (key.length !== 1) return key;
  const code = key.charCodeAt(0);
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
  if (key === '٫') return '.';
  return key;
}

/**
 * Basic calculator keys:
 * 0–9 digits · `.` or `,` decimal · + − * / (and x) operators · Enter or = equals ·
 * % percent · F9 toggles sign (as on Windows Calculator) · Backspace removes the previous input.
 *
 * ADR-014: no key clears a calculation. Clearing uses the explicit AC/C controls,
 * and Escape is left unmapped so the panel can use it to close (`isPanelDismissKey`).
 */
export function basicKeyToAction(k: KeyInput): BasicAction | null {
  if (isChord(k)) return null;
  const key = normalizeKey(k.key);
  if (/^[0-9]$/.test(key)) return { type: 'digit', digit: key };
  switch (key) {
    case '.':
    case ',':
      return { type: 'decimal' };
    case '+':
      return { type: 'operator', operator: '+' };
    case '-':
    case '−':
      return { type: 'operator', operator: '-' };
    case '*':
    case 'x':
    case 'X':
    case '×':
      return { type: 'operator', operator: '*' };
    case '/':
    case '÷':
      return { type: 'operator', operator: '/' };
    case 'Enter':
    case '=':
      return { type: 'equals' };
    case '%':
      return { type: 'percent' };
    case 'F9':
      return { type: 'toggleSign' };
    case 'Backspace':
      return { type: 'backspace' };
    default:
      return null;
  }
}

/**
 * Scientific calculator keys: printable expression characters are typed into
 * the expression; Enter or = evaluates; Backspace removes the previous input.
 * ADR-014: Escape is not mapped (it closes the panel); clearing uses the C control.
 */
export function scientificKeyToAction(k: KeyInput): ScientificAction | null {
  if (isChord(k)) return null;
  const key = normalizeKey(k.key);
  switch (key) {
    case 'Enter':
    case '=':
      return { type: 'evaluate' };
    case 'Backspace':
      return { type: 'backspace' };
    default:
      break;
  }
  if (key.length === 1 && /[0-9A-Za-z.,+\-*/^!%()π√×÷−]/.test(key)) {
    return { type: 'input', text: key };
  }
  return null;
}

/**
 * ADR-014: Escape (with no modifiers) asks the teaching-tools panel to close.
 * The widget must still check that no active modal or in-progress interaction
 * (an open menu, a drag in progress) needs the key first. That state lives in the UI.
 */
export function isPanelDismissKey(k: KeyInput): boolean {
  return k.key === 'Escape' && !isChord(k);
}
