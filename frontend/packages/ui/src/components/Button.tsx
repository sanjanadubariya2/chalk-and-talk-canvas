import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../cn';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon shown before the label. Decorative: the label names the button. */
  icon?: ReactNode;
  /** Shows a spinner, sets aria-busy and blocks clicks while keeping the label readable. */
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium select-none ' +
  'transition-colors duration-(--cat-duration-fast) ease-standard ' +
  'disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress ' +
  '[&_svg]:size-[calc(var(--cat-icon)*0.9)] [&_svg]:shrink-0 ' +
  // 44 CSS px on touch screens whatever the UI size (ADR-025).
  'pointer-coarse:min-h-11';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-on-primary shadow-xs hover:enabled:bg-primary-hover active:enabled:bg-primary-active',
  secondary:
    'bg-surface text-text border border-border-strong shadow-xs hover:enabled:bg-hover active:enabled:bg-pressed',
  ghost: 'bg-transparent text-text hover:enabled:bg-hover active:enabled:bg-pressed',
  danger: 'bg-danger text-on-danger shadow-xs hover:enabled:opacity-90',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-control-sm px-3 rounded-sm text-xs',
  md: 'h-control px-4 rounded-md text-sm',
  lg: 'h-[calc(var(--cat-control-h)*1.2)] px-5 rounded-md text-base',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  className,
  children,
  type = 'button',
  disabled,
  onClick,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {loading ? <Spinner size="sm" label={null} /> : icon}
      {children}
    </button>
  );
}
