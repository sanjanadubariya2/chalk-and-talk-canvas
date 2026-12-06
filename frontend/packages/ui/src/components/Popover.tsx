import { Popover as R } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../cn';

/**
 * Non-modal floating panel anchored to a trigger, for example the page list or a colour picker.
 * Escape or a tap outside closes it and focus returns to the trigger.
 */
export const Popover = R.Root;
export const PopoverTrigger = R.Trigger;
export const PopoverAnchor = R.Anchor;
export const PopoverClose = R.Close;

export function PopoverContent({
  className,
  sideOffset = 8,
  align = 'center',
  ...rest
}: ComponentProps<typeof R.Content>) {
  return (
    <R.Portal>
      <R.Content
        sideOffset={sideOffset}
        align={align}
        collisionPadding={8}
        className={cn(
          'z-50 max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-surface-raised p-4 text-sm text-text shadow-lg animate-in',
          className,
        )}
        {...rest}
      />
    </R.Portal>
  );
}
