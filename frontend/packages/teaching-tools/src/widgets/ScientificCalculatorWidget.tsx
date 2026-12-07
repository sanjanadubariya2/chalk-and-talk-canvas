import { Button, Field, Input } from '@cat/ui';
import { useReducer, useState, type KeyboardEvent } from 'react';
import { initialScientificState, scientificReducer, type ScientificAction } from '../calculator';
import { WidgetFrame, type WidgetChromeProps } from './WidgetFrame';

export type ScientificCalculatorWidgetProps = WidgetChromeProps;

interface Key {
  readonly label: string;
  readonly name: string;
  readonly action: ScientificAction;
}

const insert = (label: string, name: string, text = label): Key => ({
  label,
  name,
  action: { type: 'input', text },
});

const FUNCTION_KEYS: readonly Key[] = [
  insert('sin', 'sine', 'sin('),
  insert('cos', 'cosine', 'cos('),
  insert('tan', 'tangent', 'tan('),
  insert('sin⁻¹', 'inverse sine', 'asin('),
  insert('cos⁻¹', 'inverse cosine', 'acos('),
  insert('tan⁻¹', 'inverse tangent', 'atan('),
  insert('ln', 'natural logarithm', 'ln('),
  insert('log', 'logarithm base 10', 'log('),
  insert('√', 'square root', '√('),
  insert('xʸ', 'power', '^'),
  insert('x!', 'factorial', '!'),
  insert('π', 'pi'),
  insert('e', "Euler's number e"),
  insert('(', 'open bracket'),
  insert(')', 'close bracket'),
  insert('Ans', 'previous answer'),
];

const MEMORY_KEYS: readonly Key[] = [
  { label: 'MC', name: 'memory clear', action: { type: 'memoryClear' } },
  { label: 'MR', name: 'memory recall', action: { type: 'memoryRecall' } },
  { label: 'MS', name: 'memory store', action: { type: 'memoryStore' } },
  { label: 'M+', name: 'add to memory', action: { type: 'memoryAdd' } },
  { label: 'M−', name: 'subtract from memory', action: { type: 'memorySubtract' } },
];

/**
 * Scientific calculator (A4-T6): an expression field over `scientificReducer`, which parses with
 * the package's own tokenizer and parser (no `eval`). Typed errors are shown and announced next to
 * the field. Enter evaluates; Escape closes (ADR-014); nothing clears except the Clear control.
 */
export function ScientificCalculatorWidget({ onClose, framed }: ScientificCalculatorWidgetProps) {
  const [state, rawDispatch] = useReducer(scientificReducer, initialScientificState);
  // The live region speaks results and errors on evaluate only (accessibility.md S2, S3).
  const [announcement, setAnnouncement] = useState('');
  const dispatch = (action: ScientificAction) => {
    rawDispatch(action);
    if (action.type === 'evaluate') {
      const next = scientificReducer(state, action);
      setAnnouncement(next.error?.message ?? next.display);
    }
  };

  const onFieldKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      dispatch({ type: 'evaluate' });
    }
  };

  const key = (k: Key) => (
    <Button
      key={k.label}
      type="button"
      size="sm"
      variant="secondary"
      aria-label={k.name}
      onClick={() => dispatch(k.action)}
    >
      {k.label}
    </Button>
  );

  return (
    <WidgetFrame
      title="Scientific calculator"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <Field label="Expression" error={state.error?.message}>
        {(control) => (
          <Input
            {...control}
            value={state.expression}
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            className="font-mono [unicode-bidi:isolate]"
            onChange={(e) => dispatch({ type: 'setExpression', expression: e.target.value })}
            onKeyDown={onFieldKeyDown}
          />
        )}
      </Field>
      <div
        dir="ltr"
        className="rounded-sm border border-border bg-surface-sunken px-3 py-2 text-right font-mono text-2xl tabular-nums [unicode-bidi:isolate]"
      >
        {state.display}
      </div>
      <p role="status" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={state.angleMode === 'deg' ? 'primary' : 'secondary'}
          aria-pressed={state.angleMode === 'deg'}
          onClick={() => dispatch({ type: 'setAngleMode', mode: 'deg' })}
        >
          DEG
        </Button>
        <Button
          type="button"
          size="sm"
          variant={state.angleMode === 'rad' ? 'primary' : 'secondary'}
          aria-pressed={state.angleMode === 'rad'}
          onClick={() => dispatch({ type: 'setAngleMode', mode: 'rad' })}
        >
          RAD
        </Button>
        <span className="text-xs text-text-subtle">
          {state.memory !== 0 ? 'Memory in use' : 'Memory empty'}
        </span>
      </div>
      <div role="group" aria-label="Functions" dir="ltr" className="grid grid-cols-4 gap-2">
        {FUNCTION_KEYS.map(key)}
      </div>
      <div role="group" aria-label="Memory" className="grid grid-cols-5 gap-2">
        {MEMORY_KEYS.map(key)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant="ghost"
          aria-label="Clear"
          onClick={() => dispatch({ type: 'clear' })}
        >
          C
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-label="Delete last character"
          onClick={() => dispatch({ type: 'backspace' })}
        >
          ⌫
        </Button>
        <Button
          type="button"
          variant="primary"
          aria-label="Evaluate"
          onClick={() => dispatch({ type: 'evaluate' })}
        >
          =
        </Button>
      </div>
    </WidgetFrame>
  );
}
