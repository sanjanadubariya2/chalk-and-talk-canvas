import { Button } from '@cat/ui';
import { useReducer, type KeyboardEvent } from 'react';
import {
  basicKeyToAction,
  basicReducer,
  initialBasicState,
  type BasicAction,
  type BasicState,
} from '../calculator';
import { WidgetFrame, type WidgetChromeProps } from './WidgetFrame';

export type CalculatorWidgetProps = WidgetChromeProps;

interface Key {
  readonly label: string;
  /** Spoken name in words (accessibility.md S1) when the label is a symbol. */
  readonly name?: string;
  readonly action: BasicAction;
  readonly variant?: 'primary' | 'secondary' | 'ghost';
}

const op = (operator: '+' | '-' | '*' | '/', label: string, name: string): Key => ({
  label,
  name,
  action: { type: 'operator', operator },
  variant: 'secondary',
});
const digit = (d: string): Key => ({ label: d, action: { type: 'digit', digit: d } });

/** Five rows of four, like a desk calculator; `=` is last so Tab order ends there. */
const KEYS: readonly Key[] = [
  { label: 'AC', name: 'all clear', action: { type: 'clearAll' }, variant: 'ghost' },
  { label: 'CE', name: 'clear entry', action: { type: 'clearEntry' }, variant: 'ghost' },
  { label: '%', name: 'percent', action: { type: 'percent' }, variant: 'secondary' },
  op('/', '÷', 'divided by'),
  digit('7'),
  digit('8'),
  digit('9'),
  op('*', '×', 'times'),
  digit('4'),
  digit('5'),
  digit('6'),
  op('-', '−', 'minus'),
  digit('1'),
  digit('2'),
  digit('3'),
  op('+', '+', 'plus'),
  { label: '±', name: 'change sign', action: { type: 'toggleSign' }, variant: 'ghost' },
  digit('0'),
  { label: '.', name: 'decimal point', action: { type: 'decimal' } },
  { label: '=', name: 'equals', action: { type: 'equals' }, variant: 'primary' },
];

interface View {
  readonly calc: BasicState;
  /** What the live region says: results and errors only, not every digit (S2, S3). */
  readonly announcement: string;
}

function viewReducer(view: View, action: BasicAction): View {
  const calc = basicReducer(view.calc, action);
  const result =
    action.type === 'equals' ||
    action.type === 'percent' ||
    // An operator that completes a chain shows its running result.
    (action.type === 'operator' && calc.display !== view.calc.display);
  if (calc.error !== null) return { calc, announcement: calc.error };
  return { calc, announcement: result ? calc.display : view.announcement };
}

/**
 * Basic calculator (A4-T6): a thin view over `basicReducer`. Fully keyboard-operable: the keys
 * of `basicKeyToAction` work anywhere in the widget, and the buttons are ordinary buttons with
 * names in words. Results and errors are announced through a polite live region. Not persisted.
 */
export function CalculatorWidget({ onClose, framed }: CalculatorWidgetProps) {
  const [view, dispatch] = useReducer(viewReducer, {
    calc: initialBasicState,
    announcement: '',
  });

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Enter and Space on a focused button press that button (standard button behaviour).
    if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) return;
    const action = basicKeyToAction(e);
    if (action) {
      e.preventDefault();
      dispatch(action);
    }
  };

  return (
    <WidgetFrame
      title="Calculator"
      onKeyDown={onKeyDown}
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <div
        dir="ltr"
        className="rounded-sm border border-border bg-surface-sunken px-3 py-2 text-right font-mono text-2xl tabular-nums [unicode-bidi:isolate]"
      >
        {view.calc.error ?? view.calc.display}
      </div>
      <p role="status" aria-atomic="true" className="sr-only">
        {view.announcement}
      </p>
      <div role="group" aria-label="Calculator keys" dir="ltr" className="grid grid-cols-4 gap-2">
        {KEYS.map((k) => (
          <Button
            key={k.label}
            type="button"
            variant={k.variant ?? 'secondary'}
            aria-label={k.name}
            onClick={() => dispatch(k.action)}
          >
            {k.label}
          </Button>
        ))}
      </div>
    </WidgetFrame>
  );
}
