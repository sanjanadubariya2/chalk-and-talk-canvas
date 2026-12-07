import { Button, Field, Input } from '@cat/ui';
import { useState } from 'react';
import { formatNumber } from '../shared/number-format';
import { GRAVITY, type GravityPreset } from './physics';

export interface NumberFieldProps {
  readonly label: string;
  /** Shown in brackets after the label. */
  readonly unit?: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly disabled?: boolean;
  /** Accept whole numbers only. */
  readonly integer?: boolean;
  /** Called with a valid value only; invalid input is described on the field instead. */
  readonly onChange: (value: number) => void;
}

/** A number input with its unit in the label and a range check (WCAG 3.3.1). */
export function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step,
  disabled,
  integer = false,
  onChange,
}: NumberFieldProps) {
  const [text, setText] = useState(() => formatNumber(value));
  const [error, setError] = useState<string | undefined>(undefined);
  return (
    <Field label={unit === undefined ? label : `${label} (${unit})`} error={error}>
      {(control) => (
        <Input
          {...control}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (
              e.target.value.trim() === '' ||
              !Number.isFinite(v) ||
              v < min ||
              v > max ||
              (integer && !Number.isInteger(v))
            ) {
              setError(
                `Enter a ${integer ? 'whole number' : 'number'} from ${formatNumber(min)} to ${formatNumber(max)}`,
              );
              return;
            }
            setError(undefined);
            onChange(v);
          }}
        />
      )}
    </Field>
  );
}

const GRAVITY_LABELS: Readonly<Record<GravityPreset, string>> = {
  earth: 'Earth',
  moon: 'Moon',
  mars: 'Mars',
  jupiter: 'Jupiter',
};

export interface GravityPickerProps {
  readonly value: GravityPreset;
  readonly disabled?: boolean;
  readonly onChange: (preset: GravityPreset) => void;
}

/** Gravity presets as toggle buttons (`aria-pressed`), with g shown for each. */
export function GravityPicker({ value, disabled, onChange }: GravityPickerProps) {
  return (
    <div role="group" aria-label="Gravity" className="flex flex-wrap gap-2">
      {(Object.keys(GRAVITY) as GravityPreset[]).map((preset) => (
        <Button
          key={preset}
          type="button"
          size="sm"
          variant={preset === value ? 'primary' : 'secondary'}
          aria-pressed={preset === value}
          disabled={disabled}
          onClick={() => onChange(preset)}
        >
          {GRAVITY_LABELS[preset]} ({formatNumber(GRAVITY[preset])} m/s²)
        </Button>
      ))}
    </div>
  );
}
