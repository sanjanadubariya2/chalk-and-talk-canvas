import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../cn';

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title: string;
  /** Short context under the title, for example the selected element or the linked lesson. */
  subtitle?: ReactNode;
  icon?: ReactNode;
  /** Buttons in the header, right-aligned (for example a close or collapse IconButton). */
  actions?: ReactNode;
  footer?: ReactNode;
}

/**
 * Frame for side-panel content: header, scrolling body, optional footer.
 * Board sidebar tabs (Properties, Tools, Copilot) render their content inside one of these.
 */
export function Panel({
  title,
  subtitle,
  icon,
  actions,
  footer,
  children,
  className,
  ...rest
}: PanelProps) {
  return (
    <section
      aria-label={title}
      className={cn('flex h-full min-h-0 flex-col bg-surface', className)}
      {...rest}
    >
      <header className="flex min-h-control shrink-0 items-center gap-2.5 border-b border-border px-4 py-2">
        {icon && <span className="text-text-muted [&_svg]:size-icon">{icon}</span>}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading text-sm font-bold">{title}</h2>
          {subtitle && <div className="truncate text-xs text-text-subtle">{subtitle}</div>}
        </div>
        {actions}
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      {footer && <footer className="shrink-0 border-t border-border p-3">{footer}</footer>}
    </section>
  );
}

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  action?: ReactNode;
  /** "unavailable" is for features that are off or not configured, as opposed to "nothing here yet". */
  tone?: 'neutral' | 'unavailable';
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  tone = 'neutral',
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'mx-auto grid max-w-sm justify-items-center gap-3 px-6 py-10 text-center',
        className,
      )}
    >
      <span
        className={cn(
          'grid size-12 place-items-center rounded-lg [&_svg]:size-6',
          tone === 'unavailable'
            ? 'bg-warning-subtle text-warning'
            : 'bg-primary-subtle text-primary-text',
        )}
      >
        {icon}
      </span>
      <h3 className="font-heading text-base font-bold">{title}</h3>
      <div className="text-sm text-text-muted">{description}</div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
