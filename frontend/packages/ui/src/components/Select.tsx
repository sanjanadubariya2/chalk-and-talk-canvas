import { Select as R } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../cn';
import type { FieldControlProps } from './Field';

export interface SelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

export interface SelectProps extends Partial<FieldControlProps> {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  /** Accessible name when the Select is not inside a <Field>. */
  'aria-label'?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Single-choice list. Opens with Enter, Space or the arrow keys, supports type-ahead,
 * and works with touch. Use inside <Field> for a visible label: {(p) => <Select {...p} … />}
 */
export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  className,
  id,
  required,
  ...aria
}: SelectProps) {
  return (
    <R.Root
      value={value}
      onValueChange={onValueChange}
      {...(disabled ? { disabled } : {})}
      {...(required ? { required } : {})}
    >
      <R.Trigger
        {...(id ? { id } : {})}
        {...aria}
        className={cn(
          'flex h-control w-full items-center justify-between gap-2 rounded-sm border border-border-strong bg-surface px-3 text-start text-sm text-text pointer-coarse:min-h-11',
          'focus:border-primary focus:ring-3 focus:ring-primary-subtle focus:outline-none',
          'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger data-placeholder:text-text-subtle',
          className,
        )}
      >
        <R.Value {...(placeholder ? { placeholder } : {})} />
        <R.Icon className="shrink-0 text-text-muted">
          <ChevronDown className="size-4" />
        </R.Icon>
      </R.Trigger>
      <R.Portal>
        <R.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-lg border border-border bg-surface-raised p-1 shadow-lg animate-in"
        >
          <R.Viewport>
            {options.map((o) => (
              <R.Item
                key={o.value}
                value={o.value}
                {...(o.disabled ? { disabled: true } : {})}
                className="relative flex min-h-control-sm pointer-coarse:min-h-11 cursor-default items-center rounded-sm py-1.5 pe-8 ps-2.5 text-sm text-text outline-none select-none data-disabled:opacity-50 data-highlighted:bg-hover"
              >
                <R.ItemText>{o.label}</R.ItemText>
                <R.ItemIndicator className="absolute end-2.5 text-primary-text">
                  <Check className="size-4" />
                </R.ItemIndicator>
              </R.Item>
            ))}
          </R.Viewport>
        </R.Content>
      </R.Portal>
    </R.Root>
  );
}
