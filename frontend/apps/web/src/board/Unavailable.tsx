import { Button, IconButton, Tooltip, cn } from '@cat/ui';
import { useId, type ReactNode } from 'react';
import { coarseTarget, unavailableClass, useExplainUnavailable } from './explain-unavailable';

interface UnavailableProps {
  label: string;
  /** Why it is not available, in a sentence. */
  reason: string;
  icon: ReactNode;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
}

/** An icon button for a feature that is not available yet. See `useExplainUnavailable`. */
export function UnavailableIconButton({
  label,
  reason,
  icon,
  tooltipSide = 'bottom',
  className,
}: UnavailableProps) {
  const descriptionId = useId();
  const explain = useExplainUnavailable();
  return (
    <>
      <Tooltip content={`${label}: not available yet`} side={tooltipSide}>
        <IconButton
          label={label}
          icon={icon}
          tooltip={false}
          aria-disabled="true"
          aria-describedby={descriptionId}
          className={cn(coarseTarget, unavailableClass, className)}
          onClick={() => explain(label, reason)}
        />
      </Tooltip>
      <span id={descriptionId} hidden>
        Not available yet. {reason}
      </span>
    </>
  );
}

/**
 * A labelled button for a feature that is not available yet. `text` replaces the visible label
 * (the accessible name stays `label`); `null` shows the icon only.
 */
export function UnavailableButton({
  label,
  reason,
  icon,
  text,
  variant = 'secondary',
  tooltipSide = 'bottom',
  className,
}: Omit<UnavailableProps, 'icon'> & {
  icon?: ReactNode;
  text?: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const descriptionId = useId();
  const explain = useExplainUnavailable();
  return (
    <>
      <Tooltip content={`${label}: not available yet`} side={tooltipSide}>
        <Button
          variant={variant}
          icon={icon}
          aria-label={text === undefined ? undefined : label}
          aria-disabled="true"
          aria-describedby={descriptionId}
          className={cn(
            coarseTarget,
            'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
            text === null && 'w-control px-0',
            className,
          )}
          onClick={() => explain(label, reason)}
        >
          {text === undefined ? label : text}
        </Button>
      </Tooltip>
      <span id={descriptionId} hidden>
        Not available yet. {reason}
      </span>
    </>
  );
}
