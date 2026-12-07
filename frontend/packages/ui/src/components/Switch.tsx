import { Switch as R } from 'radix-ui';
import { cn } from '../cn';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Accessible name when there is no visible <label htmlFor={id}>. */
  'aria-label'?: string;
  /** Id of the text that describes what the switch does. */
  'aria-describedby'?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({ className, ...props }: SwitchProps) {
  return (
    <R.Root
      {...props}
      className={cn(
        'relative inline-flex h-[calc(var(--cat-control-h)*0.6)] w-[calc(var(--cat-control-h)*1.05)] shrink-0 items-center rounded-full border border-transparent',
        // A wider invisible hit area on touch screens, so the target reaches 44 px (ADR-025).
        'pointer-coarse:after:absolute pointer-coarse:after:-inset-3',
        'bg-border-strong transition-colors duration-(--cat-duration-fast) data-[state=checked]:bg-primary disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      <R.Thumb className="block aspect-square h-[calc(var(--cat-control-h)*0.6-6px)] translate-x-[2px] rounded-full bg-white shadow-sm transition-transform duration-(--cat-duration-base) ease-standard data-[state=checked]:translate-x-[calc(var(--cat-control-h)*0.45)]" />
    </R.Root>
  );
}
