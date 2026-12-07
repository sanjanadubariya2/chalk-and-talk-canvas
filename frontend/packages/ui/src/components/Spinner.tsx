import type { HTMLAttributes } from 'react';
import { cn } from '../cn';
import { useT } from '../i18n/i18n-context';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  /** Accessible status text (default: "Loading"). Pass null when the parent already announces it. */
  label?: string | null;
  className?: string;
}

const px = { sm: 14, md: 20, lg: 28 } as const;

export function Spinner({ size = 'md', label: given, className }: SpinnerProps) {
  const t = useT();
  const label = given === undefined ? t('ui.spinner.loading') : given;
  const s = px[size];
  return (
    <span role={label ? 'status' : undefined} className={cn('inline-flex', className)}>
      <svg
        width={s}
        height={s}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="animate-spin motion-reduce:animate-none"
      >
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
        <path
          d="M21 12a9 9 0 0 0-9-9"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

/** Placeholder block for loading layouts. Size it with className (for example "h-4 w-32"). */
export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block rounded-sm bg-pressed animate-pulse motion-reduce:animate-none',
        className,
      )}
      {...rest}
    />
  );
}
