import { Checkbox as R } from 'radix-ui';
import { Check, Minus } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '../cn';

export interface CheckboxProps {
  /** `"indeterminate"` shows a partial selection, for example "some pages selected". */
  checked: boolean | 'indeterminate';
  onCheckedChange: (checked: boolean) => void;
  /** Visible label. Clicking it toggles the box; it is also the accessible name. */
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function Checkbox({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  className,
}: CheckboxProps) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className={cn('flex items-start gap-1', className)}>
      {/* The tap target is a full control-sized square; the visible box stays small. */}
      <R.Root
        id={id}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        {...(disabled ? { disabled } : {})}
        {...(description ? { 'aria-describedby': descId } : {})}
        className="group grid size-control shrink-0 place-items-center rounded-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={cn(
            'grid size-[1.125rem] place-items-center rounded-xs border border-border-strong bg-surface text-on-primary transition-colors',
            'group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary',
            'group-data-[state=indeterminate]:border-primary group-data-[state=indeterminate]:bg-primary',
          )}
        >
          <R.Indicator>
            {checked === 'indeterminate' ? (
              <Minus className="size-3.5" strokeWidth={3} />
            ) : (
              <Check className="size-3.5" strokeWidth={3} />
            )}
          </R.Indicator>
        </span>
      </R.Root>
      <div className="grid min-h-control content-center gap-0.5">
        <label htmlFor={id} className="cursor-pointer text-sm text-text select-none">
          {label}
        </label>
        {description && (
          <p id={descId} className="text-xs text-text-subtle">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
