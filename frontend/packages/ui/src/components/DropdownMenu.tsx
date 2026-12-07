import { DropdownMenu as R } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../cn';

/**
 * Non-modal by default. A modal Radix menu sets aria-hidden on the rest of the page while its
 * focusable controls stay in the DOM, which axe reports as aria-hidden-focus (WCAG 4.1.2). A
 * non-modal menu still closes on Escape, on a click or tap outside and when focus leaves it, and
 * returns focus to its trigger. Pass `modal` to opt back in.
 */
export function DropdownMenu({ modal = false, ...rest }: ComponentProps<typeof R.Root>) {
  return <R.Root modal={modal} {...rest} />;
}
export const DropdownMenuTrigger = R.Trigger;
export const DropdownMenuGroup = R.Group;
export const DropdownMenuRadioGroup = R.RadioGroup;

const item =
  'flex min-h-control-sm pointer-coarse:min-h-11 cursor-default select-none items-center gap-2.5 rounded-sm px-2.5 text-sm text-text outline-none ' +
  'data-highlighted:bg-hover data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-[calc(var(--cat-icon)*0.9)] [&_svg]:text-text-muted';

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = 'end',
  ...rest
}: ComponentProps<typeof R.Content>) {
  return (
    <R.Portal>
      <R.Content
        sideOffset={sideOffset}
        align={align}
        collisionPadding={8}
        className={cn(
          'z-50 min-w-52 rounded-lg border border-border bg-surface-raised p-1 shadow-lg animate-in',
          className,
        )}
        {...rest}
      />
    </R.Portal>
  );
}

export function DropdownMenuItem({
  className,
  tone = 'default',
  ...rest
}: ComponentProps<typeof R.Item> & { tone?: 'default' | 'danger' }) {
  return (
    <R.Item
      className={cn(item, tone === 'danger' && 'text-danger [&_svg]:text-danger', className)}
      {...rest}
    />
  );
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...rest
}: ComponentProps<typeof R.RadioItem>) {
  return (
    <R.RadioItem className={cn(item, className)} {...rest}>
      <span className="grid w-4 place-items-center">
        <R.ItemIndicator>
          <span className="block size-2 rounded-full bg-primary" />
        </R.ItemIndicator>
      </span>
      {children}
    </R.RadioItem>
  );
}

export function DropdownMenuLabel({ className, ...rest }: ComponentProps<typeof R.Label>) {
  return (
    <R.Label
      className={cn('px-2.5 pt-2 pb-1 text-xs font-semibold text-text-subtle', className)}
      {...rest}
    />
  );
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return <R.Separator className={cn('my-1 h-px bg-border', className)} />;
}
