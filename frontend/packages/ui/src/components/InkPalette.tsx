import { useId } from 'react';
import { cn } from '../cn';
import { INK_SLOTS, resolveInk, surfaceBackground, type InkChoice, type SurfaceRef } from '../ink';
import { CANVAS_SURFACES } from '../surfaces';

export interface InkPaletteProps {
  /** The page surface the ink will be drawn on: a preset id or the page background colour. */
  surface: SurfaceRef;
  /** The current choice. Custom colours show no slot as chosen. */
  value: InkChoice;
  /** The teacher's choice and the hex to store on new elements (ADR-017). */
  onChange: (choice: InkChoice, hex: string) => void;
  legend?: string;
  className?: string;
}

const choiceKey = (c: InkChoice) =>
  c.kind === 'slot' ? c.slot : c.kind === 'default' ? 'default' : null;

/**
 * Theme-aware ink (A1-T18, ADR-017): Default plus the six colour slots, each shown in the shade
 * for this page's surface. The choice is a slot; the hex is resolved for the surface when an
 * element is created and stored fixed, so ink already on the board never changes colour.
 * Native radio buttons: Tab enters the group and the arrow keys move the choice.
 */
export function InkPalette({
  surface,
  value,
  onChange,
  legend = 'Ink colour',
  className,
}: InkPaletteProps) {
  const name = useId();
  const hintId = `${name}-hint`;
  const background = surfaceBackground(surface);
  const surfaceLabel =
    CANVAS_SURFACES.find((s) => s.background === background)?.label ?? 'this page';
  const options: { key: string; label: string; choice: InkChoice }[] = [
    { key: 'default', label: 'Default ink', choice: { kind: 'default' } },
    ...INK_SLOTS.map((slot) => ({
      key: slot.id,
      label: slot.label,
      choice: { kind: 'slot', slot: slot.id } as const,
    })),
  ];
  const selected = choiceKey(value);

  return (
    <fieldset className={cn('grid gap-2', className)} aria-describedby={hintId}>
      <legend className="text-sm font-semibold text-text">{legend}</legend>
      <p id={hintId} className="-mt-1 text-xs text-text-muted">
        Shades suit {surfaceLabel === 'this page' ? 'this page' : `${surfaceLabel} pages`}. Ink
        already on the board keeps its colour.
      </p>
      <div
        className="flex flex-wrap gap-1.5 rounded-md p-1.5"
        style={{ backgroundColor: background }}
      >
        {options.map(({ key, label, choice }) => {
          const hex = resolveInk(choice, surface);
          return (
            <label
              key={key}
              title={label}
              className={cn(
                'grid size-[calc(var(--cat-control-h-sm)*1.1)] cursor-pointer place-items-center rounded-full pointer-coarse:size-11',
                'ring-offset-2 has-checked:ring-2 has-checked:ring-primary',
                'has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-focus',
              )}
              style={{ ['--tw-ring-offset-color' as string]: background }}
            >
              <input
                type="radio"
                name={name}
                value={key}
                checked={selected === key}
                onChange={() => onChange(choice, hex)}
                aria-label={label}
                className="sr-only"
              />
              <span
                aria-hidden
                data-ink={hex}
                className="block size-3/4 rounded-full"
                style={{ backgroundColor: hex }}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
