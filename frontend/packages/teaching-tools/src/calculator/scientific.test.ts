import { describe, expect, it } from 'vitest';
import { scientificKeyToAction } from './keymap';
import {
  initialScientificState,
  scientificReducer,
  type ScientificAction,
  type ScientificState,
} from './scientific';

const run = (
  actions: ScientificAction[],
  from: ScientificState = initialScientificState,
): ScientificState => actions.reduce(scientificReducer, from);

const type = (text: string): ScientificAction => ({ type: 'input', text });
const evaluate: ScientificAction = { type: 'evaluate' };

describe('scientific calculator session', () => {
  it('defaults to degree mode', () => {
    expect(initialScientificState.angleMode).toBe('deg');
  });

  it('evaluates the expression and stores Ans', () => {
    const s = run([type('sin(30)'), evaluate]);
    expect(s.display).toBe('0.5');
    expect(s.ans).toBe(0.5);
    expect(s.justEvaluated).toBe(true);
    expect(s.error).toBeNull();
  });

  it('continues from the result when an operator is typed after evaluating', () => {
    const s = run([type('2+3'), evaluate, type('*'), type('4')]);
    expect(s.expression).toBe('Ans*4');
    expect(run([evaluate], s).display).toBe('20');
  });

  it.each(['+', '-', '−', '×', '÷', '^', '!', '%'])('operator %s continues from Ans', (op) => {
    expect(run([type('5'), evaluate, type(op)]).expression).toBe(`Ans${op}`);
  });

  it('starts a new expression when a digit or function is typed after evaluating', () => {
    expect(run([type('2+3'), evaluate, type('7')]).expression).toBe('7');
    expect(run([type('2+3'), evaluate, type('sin(')]).expression).toBe('sin(');
  });

  it('pressing evaluate again after a result does nothing', () => {
    const s = run([type('2+3'), evaluate]);
    expect(scientificReducer(s, evaluate)).toBe(s);
  });

  it('respects angle mode and toggling it', () => {
    const rad = run([{ type: 'setAngleMode', mode: 'rad' }, type('cos(pi)'), evaluate]);
    expect(rad.display).toBe('-1');
    expect(run([{ type: 'toggleAngleMode' }]).angleMode).toBe('rad');
    expect(run([{ type: 'toggleAngleMode' }, { type: 'toggleAngleMode' }]).angleMode).toBe('deg');
  });

  it('keeps a typed error and clears it on the next edit', () => {
    const s = run([type('1/0'), evaluate]);
    expect(s.error?.kind).toBe('division-by-zero');
    expect(s.justEvaluated).toBe(false);
    expect(s.display).toBe('0');
    const edited = run([{ type: 'backspace' }], s);
    expect(edited.error).toBeNull();
    expect(edited.expression).toBe('1/');
  });

  it('backspace and clear edit the expression', () => {
    expect(run([type('123'), { type: 'backspace' }]).expression).toBe('12');
    expect(run([type('1'), { type: 'backspace' }, { type: 'backspace' }]).expression).toBe('');
    const cleared = run([type('9'), evaluate, type('+1'), { type: 'clear' }]);
    expect(cleared).toMatchObject({ expression: '', display: '0', error: null, ans: 9 });
  });

  it('setExpression replaces the expression', () => {
    expect(run([type('1'), { type: 'setExpression', expression: '2^8' }, evaluate]).display).toBe(
      '256',
    );
  });
});

describe('scientific calculator memory', () => {
  it('MS stores the evaluated expression; MR inserts M', () => {
    const s = run([type('6*7'), { type: 'memoryStore' }]);
    expect(s.memory).toBe(42);
    const recalled = run([{ type: 'clear' }, { type: 'memoryRecall' }, type('+1'), evaluate], s);
    expect(recalled.display).toBe('43');
  });

  it('M+ and M− accumulate the current value', () => {
    const s = run([
      type('10'),
      { type: 'memoryAdd' },
      { type: 'setExpression', expression: '3' },
      { type: 'memoryAdd' },
      { type: 'setExpression', expression: '1' },
      { type: 'memorySubtract' },
    ]);
    expect(s.memory).toBe(12);
  });

  it('uses the last result when the expression was just evaluated or is empty', () => {
    const s = run([type('2+2'), evaluate, { type: 'memoryAdd' }]);
    expect(s.memory).toBe(4);
    const empty = run([{ type: 'clear' }, { type: 'memoryAdd' }], s);
    expect(empty.memory).toBe(8);
  });

  it('MC clears memory', () => {
    expect(run([type('5'), { type: 'memoryStore' }, { type: 'memoryClear' }]).memory).toBe(0);
  });

  it('reports an error and leaves memory unchanged if the expression is invalid', () => {
    const s = run([
      type('5'),
      { type: 'memoryStore' },
      { type: 'setExpression', expression: 'sqrt(-1)' },
      { type: 'memoryAdd' },
    ]);
    expect(s.memory).toBe(5);
    expect(s.error?.kind).toBe('domain');
  });

  it('MR after a result starts a new expression with M', () => {
    expect(run([type('1+1'), evaluate, { type: 'memoryRecall' }]).expression).toBe('M');
  });
});

describe('scientific keyboard mapping', () => {
  it('maps Enter/= and Backspace to commands', () => {
    expect(scientificKeyToAction({ key: 'Enter' })).toEqual({ type: 'evaluate' });
    expect(scientificKeyToAction({ key: '=' })).toEqual({ type: 'evaluate' });
    expect(scientificKeyToAction({ key: 'Backspace' })).toEqual({ type: 'backspace' });
  });

  it('ADR-014: Escape is not a calculator key, so it cannot erase the expression', () => {
    expect(scientificKeyToAction({ key: 'Escape' })).toBeNull();
  });

  it.each(['7', '.', '+', '-', '*', '/', '^', '!', '%', '(', ')', ',', 's', 'E', 'π', '√', '×'])(
    'types %s into the expression',
    (key) => {
      expect(scientificKeyToAction({ key })).toEqual({ type: 'input', text: key });
    },
  );

  it('ignores Tab, Space, navigation keys and shortcut chords', () => {
    for (const key of ['Tab', ' ', 'ArrowLeft', 'Shift', 'F5'])
      expect(scientificKeyToAction({ key })).toBeNull();
    expect(scientificKeyToAction({ key: 'v', ctrlKey: true })).toBeNull();
  });

  it('typing a whole expression via keys evaluates correctly', () => {
    const keys = [...'2^(1+2)*sin(30)', 'Enter'];
    let s = initialScientificState;
    for (const key of keys) {
      const a = scientificKeyToAction({ key });
      if (a) s = scientificReducer(s, a);
    }
    expect(s.display).toBe('4');
  });
});
