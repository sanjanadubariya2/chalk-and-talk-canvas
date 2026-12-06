import { Toolbar as R } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../cn';
import { iconButtonClass } from './icon-button-class';
import { Tooltip } from './Tooltip';

/**
 * Toolbar with roving focus: Tab enters once, arrow keys move between items (via Radix Toolbar).
 * The canvas tool rail is a vertical Toolbar with a single-select ToolbarToggleGroup.
 */
export function Toolbar({
  className,
  orientation = 'horizontal',
  ...rest
}: ComponentProps<typeof R.Root>) {
  return (
    <R.Root
      orientation={orientation}
      className={cn(
        'flex gap-1',
        orientation === 'vertical' ? 'flex-col items-center' : 'flex-row items-center',
        className,
      )}
      {...rest}
    />
  );
}

export function ToolbarSeparator({ className }: { className?: string }) {
  return (
    <R.Separator
      className={cn(
        'shrink-0 bg-border data-[orientation=horizontal]:mx-1 data-[orientation=horizontal]:h-6 data-[orientation=horizontal]:w-px data-[orientation=vertical]:my-1 data-[orientation=vertical]:h-px data-[orientation=vertical]:w-6',
        className,
      )}
    />
  );
}

interface ToolbarItemBase {
  label: string;
  icon: ReactNode;
  shortcut?: string;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
  size?: 'control' | 'tool';
}

export function ToolbarButton({
  label,
  icon,
  shortcut,
  tooltipSide = 'bottom',
  size = 'control',
  className,
  ...rest
}: ToolbarItemBase & Omit<ComponentProps<typeof R.Button>, 'children'>) {
  return (
    <Tooltip content={label} side={tooltipSide} {...(shortcut ? { shortcut } : {})}>
      <R.Button aria-label={label} className={cn(iconButtonClass(size), className)} {...rest}>
        {icon}
      </R.Button>
    </Tooltip>
  );
}

/** Single-select group, e.g. the active drawing tool. Selecting the active item again keeps it selected. */
export function ToolbarToggleGroup({
  value,
  onValueChange,
  label,
  orientation = 'horizontal',
  className,
  children,
}: {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  /** Match the parent Toolbar's orientation. */
  orientation?: 'horizontal' | 'vertical';
  className?: string;
  children: ReactNode;
}) {
  return (
    <R.ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => {
        if (v) onValueChange(v);
      }}
      aria-label={label}
      className={cn('flex gap-1', orientation === 'vertical' ? 'flex-col' : 'flex-row', className)}
    >
      {children}
    </R.ToggleGroup>
  );
}

export function ToolbarToggleItem({
  value,
  label,
  icon,
  shortcut,
  tooltipSide = 'bottom',
  size = 'tool',
  className,
  disabled,
}: ToolbarItemBase & {
  value: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Tooltip content={label} side={tooltipSide} {...(shortcut ? { shortcut } : {})}>
      <R.ToggleItem
        value={value}
        aria-label={label}
        className={cn(iconButtonClass(size), className)}
        {...(disabled ? { disabled } : {})}
      >
        {icon}
      </R.ToggleItem>
    </Tooltip>
  );
}
