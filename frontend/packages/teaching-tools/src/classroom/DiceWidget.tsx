import { Button } from '@cat/ui';
import { useId, useState } from 'react';
import { NumberField } from '../simulations/controls';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import {
  CLASSROOM_LIMITS,
  DICE_SIDES,
  cryptoRandomInt,
  randomInRange,
  rollDice,
  type DiceSides,
  type RandomInt,
} from './random';

export interface DiceWidgetProps extends WidgetChromeProps {
  /** Random source; default Web Crypto. For tests. */
  readonly random?: RandomInt;
}

const listFormat = (values: readonly number[]) =>
  values.length <= 1
    ? values.join('')
    : `${values.slice(0, -1).join(', ')} and ${String(values[values.length - 1])}`;

/** Dice (1–4 dice of 4 to 20 sides) and a random whole number in a range (A4-T9). Not persisted. */
export function DiceWidget({ onClose, framed, random = cryptoRandomInt }: DiceWidgetProps) {
  const id = useId();
  const [count, setCount] = useState(2);
  const [sides, setSides] = useState<DiceSides>(6);
  const [roll, setRoll] = useState<readonly number[]>([]);
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(10);
  const [picked, setPicked] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const rangeError = min > max ? 'The lowest number must not be above the highest' : undefined;
  const total = roll.reduce((a, b) => a + b, 0);

  return (
    <WidgetFrame
      title="Dice and random numbers"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <section aria-labelledby={`${id}-dice`} className="grid gap-2">
        <h3 id={`${id}-dice`} className="text-sm font-semibold">
          Dice
        </h3>
        <div role="group" aria-label="Number of dice" className="flex flex-wrap gap-1">
          {Array.from({ length: CLASSROOM_LIMITS.maxDice }, (_, i) => i + 1).map((n) => (
            <Button
              key={n}
              type="button"
              size="sm"
              variant={n === count ? 'primary' : 'secondary'}
              aria-pressed={n === count}
              aria-label={`${n} ${n === 1 ? 'die' : 'dice'}`}
              onClick={() => setCount(n)}
            >
              {n}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Sides on each die" className="flex flex-wrap gap-1">
          {DICE_SIDES.map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant={s === sides ? 'primary' : 'secondary'}
              aria-pressed={s === sides}
              aria-label={`D${s}, ${s} sides`}
              onClick={() => setSides(s)}
            >
              {`D${s}`}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          variant="primary"
          onClick={() => {
            const values = rollDice(count, sides, random);
            setRoll(values);
            setAnnouncement(
              values.length === 1
                ? `Rolled ${listFormat(values)}`
                : `Rolled ${listFormat(values)}, total ${values.reduce((a, b) => a + b, 0)}`,
            );
          }}
        >
          Roll
        </Button>
        {roll.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2" aria-hidden="true">
            {roll.map((v, i) => (
              <span
                key={i}
                className="grid size-14 place-items-center rounded-md border-2 border-border-strong text-3xl font-semibold tabular-nums"
              >
                {v}
              </span>
            ))}
            {roll.length > 1 && <span className="text-xl tabular-nums">= {total}</span>}
          </div>
        )}
      </section>
      <section aria-labelledby={`${id}-range`} className="grid gap-2">
        <h3 id={`${id}-range`} className="text-sm font-semibold">
          Random number
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="From"
            value={min}
            min={CLASSROOM_LIMITS.minNumber}
            max={CLASSROOM_LIMITS.maxNumber}
            step={1}
            integer
            onChange={setMin}
          />
          <NumberField
            label="To"
            value={max}
            min={CLASSROOM_LIMITS.minNumber}
            max={CLASSROOM_LIMITS.maxNumber}
            step={1}
            integer
            onChange={setMax}
          />
        </div>
        {rangeError && (
          <p role="alert" className="text-sm text-danger">
            {rangeError}
          </p>
        )}
        <Button
          type="button"
          variant="secondary"
          disabled={rangeError !== undefined}
          onClick={() => {
            const value = randomInRange(min, max, random);
            setPicked(value);
            setAnnouncement(`Picked ${value}`);
          }}
        >
          Pick a number
        </Button>
        {picked !== null && (
          <p aria-hidden="true" className="text-center text-4xl font-semibold tabular-nums">
            {picked}
          </p>
        )}
      </section>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </WidgetFrame>
  );
}
