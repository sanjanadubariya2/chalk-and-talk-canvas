import { formatNumber } from '../shared/number-format';

/**
 * Basic (four-function) calculator state machine.
 *
 * Semantics follow a typical classroom desk calculator (immediate execution):
 * - Operations are applied left to right as they are entered: 2 + 3 × 4 = 20.
 *   (Use the scientific calculator for precedence.)
 * - Pressing an operator twice replaces it: 2 + × 3 = 6.
 * - Chaining: 2 + 3 + shows 5, then continues.
 * - `=` with no new operand reuses the displayed value: 5 + = → 10.
 * - Repeated `=` repeats the last operation: 2 + 3 = = → 8.
 * - `%`: after + or −, x% means x percent of the accumulator (200 + 10% → 220);
 *   after × or ÷, x% is x / 100 (50 × 10% → 5); on its own, x% is x / 100.
 * - `±` toggles the sign of the entry (typing "-0" then 5 gives -5).
 * - CE clears the current entry only; AC clears everything.
 * - Backspace removes the last typed digit; it does nothing to a computed result.
 * - Entry is limited to 12 digits. Results display at 12 significant digits.
 * - Division by zero and overflow put the calculator in an error state. Only a
 *   digit, decimal point, CE or AC leaves it; operators are ignored.
 */
export type BasicOperator = '+' | '-' | '*' | '/';

export type BasicAction =
  | { readonly type: 'digit'; readonly digit: string }
  | { readonly type: 'decimal' }
  | { readonly type: 'operator'; readonly operator: BasicOperator }
  | { readonly type: 'equals' }
  | { readonly type: 'percent' }
  | { readonly type: 'toggleSign' }
  | { readonly type: 'clearEntry' }
  | { readonly type: 'clearAll' }
  | { readonly type: 'backspace' };

export interface BasicState {
  /** Text to show on the calculator screen. */
  readonly display: string;
  /** Numeric value of the current entry (unrounded for computed results). */
  readonly entry: number;
  /** True while the user is typing digits into `display`. */
  readonly typing: boolean;
  /** True when the entry is a new operand entered since the last operator or `=`. */
  readonly fresh: boolean;
  readonly accumulator: number | null;
  readonly pending: BasicOperator | null;
  /** Operation repeated by consecutive `=` presses. */
  readonly repeat: { readonly operator: BasicOperator; readonly operand: number } | null;
  /** Error message, or null. */
  readonly error: string | null;
}

export const MAX_ENTRY_DIGITS = 12;

export const initialBasicState: BasicState = {
  display: '0',
  entry: 0,
  typing: false,
  fresh: false,
  accumulator: null,
  pending: null,
  repeat: null,
  error: null,
};

type Computation = { readonly value: number } | { readonly error: string };

function compute(a: number, operator: BasicOperator, b: number): Computation {
  let value: number;
  switch (operator) {
    case '+':
      value = a + b;
      break;
    case '-':
      value = a - b;
      break;
    case '*':
      value = a * b;
      break;
    case '/':
      if (b === 0) return { error: 'Cannot divide by zero' };
      value = a / b;
      break;
  }
  if (!Number.isFinite(value)) return { error: 'Result is too large' };
  return { value: value === 0 ? 0 : value };
}

function showResult(state: BasicState, value: number): BasicState {
  return {
    ...state,
    display: formatNumber(value),
    entry: value,
    typing: false,
    fresh: false,
    error: null,
  };
}

function showError(message: string): BasicState {
  return { ...initialBasicState, display: 'Error', error: message };
}

const digitCount = (text: string): number => text.replace(/[^0-9]/g, '').length;

export function basicReducer(state: BasicState, action: BasicAction): BasicState {
  // In the error state only entry-starting keys and clears do anything.
  if (state.error !== null) {
    if (action.type === 'digit' || action.type === 'decimal')
      return basicReducer(initialBasicState, action);
    if (action.type === 'clearEntry' || action.type === 'clearAll') return initialBasicState;
    return state;
  }

  switch (action.type) {
    case 'digit': {
      if (!/^[0-9]$/.test(action.digit)) return state;
      let display: string;
      if (!state.typing) display = action.digit;
      else if (state.display === '0') display = action.digit;
      else if (state.display === '-0') display = `-${action.digit}`;
      else if (digitCount(state.display) >= MAX_ENTRY_DIGITS) return state;
      else display = state.display + action.digit;
      return { ...state, display, entry: Number(display), typing: true, fresh: true };
    }
    case 'decimal': {
      if (!state.typing) return { ...state, display: '0.', entry: 0, typing: true, fresh: true };
      if (state.display.includes('.')) return state;
      return { ...state, display: `${state.display}.` };
    }
    case 'operator': {
      if (state.pending !== null && state.accumulator !== null && state.fresh) {
        const r = compute(state.accumulator, state.pending, state.entry);
        if ('error' in r) return showError(r.error);
        return {
          ...showResult(state, r.value),
          accumulator: r.value,
          pending: action.operator,
          repeat: null,
        };
      }
      if (state.pending !== null) return { ...state, pending: action.operator };
      return {
        ...state,
        accumulator: state.entry,
        pending: action.operator,
        typing: false,
        fresh: false,
        repeat: null,
      };
    }
    case 'equals': {
      if (state.pending !== null && state.accumulator !== null) {
        const operand = state.entry;
        const r = compute(state.accumulator, state.pending, operand);
        if ('error' in r) return showError(r.error);
        return {
          ...showResult(state, r.value),
          accumulator: null,
          pending: null,
          repeat: { operator: state.pending, operand },
        };
      }
      if (state.repeat !== null) {
        const r = compute(state.entry, state.repeat.operator, state.repeat.operand);
        if ('error' in r) return showError(r.error);
        return showResult(state, r.value);
      }
      return { ...state, typing: false, fresh: false };
    }
    case 'percent': {
      let value: number;
      if (state.accumulator !== null && (state.pending === '+' || state.pending === '-')) {
        value = (state.accumulator * state.entry) / 100;
      } else {
        value = state.entry / 100;
      }
      return { ...showResult(state, value), fresh: true };
    }
    case 'toggleSign': {
      if (state.typing) {
        const display = state.display.startsWith('-')
          ? state.display.slice(1)
          : `-${state.display}`;
        return { ...state, display, entry: Number(display) };
      }
      // ± before typing starts a negative entry ("-0"), so ± 5 gives -5.
      if (state.entry === 0)
        return { ...state, display: '-0', entry: 0, typing: true, fresh: true };
      return {
        ...showResult(state, state.entry === 0 ? 0 : -state.entry),
        fresh: state.pending !== null || state.fresh,
      };
    }
    case 'clearEntry':
      return { ...state, display: '0', entry: 0, typing: false, fresh: true };
    case 'clearAll':
      return initialBasicState;
    case 'backspace': {
      if (!state.typing) return state;
      let display = state.display.slice(0, -1);
      if (display === '' || display === '-') display = '0';
      return { ...state, display, entry: Number(display) };
    }
  }
}
