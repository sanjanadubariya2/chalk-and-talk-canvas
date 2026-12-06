import { formatNumber } from '../shared/number-format';
import type { CalcError } from './errors';
import { evaluateExpression, type AngleMode } from './evaluator';

/**
 * Scientific calculator session: an editable expression plus Ans, memory (M)
 * and angle mode. A pure reducer, so the widget (Wave 3) is a thin view over it.
 *
 * Behaviour:
 * - `evaluate` computes the expression. On success `ans` becomes the result.
 * - After a successful evaluation, typing an operator (+ − × ÷ ^ ! %) continues
 *   from the result ("Ans+"), while typing anything else starts a new expression.
 * - Memory keys: MC clears, MS stores, M+ / M− add or subtract the current value,
 *   MR inserts `M` into the expression. The "current value" is the evaluated
 *   expression, or the last result when the expression is empty or was just evaluated.
 * - Errors are kept in `error` and cleared by the next edit.
 */
export interface ScientificState {
  readonly expression: string;
  readonly angleMode: AngleMode;
  readonly ans: number;
  readonly memory: number;
  /** Last successful result, formatted for display (12 significant digits). */
  readonly display: string;
  readonly error: CalcError | null;
  /** True right after a successful `evaluate`. */
  readonly justEvaluated: boolean;
}

export type ScientificAction =
  | { readonly type: 'input'; readonly text: string }
  | { readonly type: 'setExpression'; readonly expression: string }
  | { readonly type: 'backspace' }
  | { readonly type: 'clear' }
  | { readonly type: 'evaluate' }
  | { readonly type: 'setAngleMode'; readonly mode: AngleMode }
  | { readonly type: 'toggleAngleMode' }
  | { readonly type: 'memoryClear' }
  | { readonly type: 'memoryRecall' }
  | { readonly type: 'memoryStore' }
  | { readonly type: 'memoryAdd' }
  | { readonly type: 'memorySubtract' };

export const initialScientificState: ScientificState = {
  expression: '',
  angleMode: 'deg',
  ans: 0,
  memory: 0,
  display: '0',
  error: null,
  justEvaluated: false,
};

const CONTINUING_OPERATOR = /^[+\-−*×/÷^!%]/;

function currentValue(state: ScientificState): { value: number } | { error: CalcError } {
  if (state.expression.trim() === '' || state.justEvaluated) return { value: state.ans };
  const r = evaluateExpression(state.expression, state);
  return r.ok ? { value: r.value } : { error: r.error };
}

function applyToMemory(
  state: ScientificState,
  combine: (memory: number, value: number) => number,
): ScientificState {
  const current = currentValue(state);
  if ('error' in current) return { ...state, error: current.error };
  const memory = combine(state.memory, current.value);
  if (!Number.isFinite(memory))
    return { ...state, error: { kind: 'overflow', message: 'Memory value is too large' } };
  return { ...state, memory: memory === 0 ? 0 : memory, error: null };
}

export function scientificReducer(
  state: ScientificState,
  action: ScientificAction,
): ScientificState {
  switch (action.type) {
    case 'input': {
      let expression: string;
      if (state.justEvaluated) {
        expression = CONTINUING_OPERATOR.test(action.text) ? `Ans${action.text}` : action.text;
      } else {
        expression = state.expression + action.text;
      }
      return { ...state, expression, error: null, justEvaluated: false };
    }
    case 'setExpression':
      return { ...state, expression: action.expression, error: null, justEvaluated: false };
    case 'backspace':
      if (state.justEvaluated) return { ...state, error: null };
      return { ...state, expression: state.expression.slice(0, -1), error: null };
    case 'clear':
      return { ...state, expression: '', display: '0', error: null, justEvaluated: false };
    case 'evaluate': {
      if (state.justEvaluated) return state;
      const r = evaluateExpression(state.expression, state);
      if (!r.ok) return { ...state, error: r.error, justEvaluated: false };
      return {
        ...state,
        ans: r.value,
        display: formatNumber(r.value),
        error: null,
        justEvaluated: true,
      };
    }
    case 'setAngleMode':
      return { ...state, angleMode: action.mode };
    case 'toggleAngleMode':
      return { ...state, angleMode: state.angleMode === 'deg' ? 'rad' : 'deg' };
    case 'memoryClear':
      return { ...state, memory: 0 };
    case 'memoryRecall':
      return scientificReducer(state, { type: 'input', text: 'M' });
    case 'memoryStore':
      return applyToMemory(state, (_m, v) => v);
    case 'memoryAdd':
      return applyToMemory(state, (m, v) => m + v);
    case 'memorySubtract':
      return applyToMemory(state, (m, v) => m - v);
  }
}
