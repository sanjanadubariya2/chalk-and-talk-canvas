import { cn } from '@cat/ui';
import { useId, type ReactNode } from 'react';

export interface Choice<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/**
 * A segmented single choice built on native radio buttons: Tab enters the group, arrow keys move
 * the choice, and the legend and hint name it for assistive technology.
 */
export function ChoiceGroup<T extends string>({
  legend,
  hint,
  value,
  choices,
  onChange,
}: {
  legend: string;
  hint?: ReactNode;
  value: T;
  choices: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  const hintId = `${name}-hint`;
  return (
    <fieldset className="grid gap-2" {...(hint ? { 'aria-describedby': hintId } : {})}>
      <legend className="text-sm font-semibold text-text">{legend}</legend>
      {hint && (
        <p id={hintId} className="-mt-1 text-xs text-text-muted">
          {hint}
        </p>
      )}
      <div className="flex flex-wrap gap-1 rounded-md bg-surface-sunken p-1">
        {choices.map((c) => (
          <label
            key={c.value}
            className={cn(
              'flex min-h-control-sm min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2.5 text-sm font-medium whitespace-nowrap text-text-muted',
              'pointer-coarse:min-h-11 has-checked:bg-surface has-checked:text-text has-checked:shadow-sm hover:text-text',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus',
              '[&_svg]:size-[calc(var(--cat-icon)*0.85)] [&_svg]:shrink-0',
            )}
          >
            <input
              type="radio"
              name={name}
              value={c.value}
              checked={value === c.value}
              onChange={() => onChange(c.value)}
              className="sr-only"
            />
            {c.icon && <span aria-hidden>{c.icon}</span>}
            {c.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
