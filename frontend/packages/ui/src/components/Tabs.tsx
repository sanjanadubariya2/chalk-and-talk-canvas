import { Tabs as R } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../cn';

/** Arrow keys move between tabs; Home and End jump to the ends (WAI-ARIA tabs pattern, via Radix). */
export const Tabs = R.Root;

export function TabsList({ className, ...rest }: ComponentProps<typeof R.List>) {
  return (
    <R.List
      className={cn('flex items-stretch gap-1 border-b border-border', className)}
      {...rest}
    />
  );
}

export function TabsTrigger({ className, ...rest }: ComponentProps<typeof R.Trigger>) {
  return (
    <R.Trigger
      className={cn(
        '-mb-px inline-flex h-control items-center gap-1.5 border-b-2 border-transparent px-3 text-sm font-medium text-text-muted pointer-coarse:min-h-11',
        'hover:text-text data-[state=active]:border-primary data-[state=active]:text-text [&_svg]:size-[calc(var(--cat-icon)*0.85)] [&_svg]:shrink-0',
        className,
      )}
      {...rest}
    />
  );
}

export function TabsContent({ className, ...rest }: ComponentProps<typeof R.Content>) {
  return <R.Content className={cn('outline-none', className)} {...rest} />;
}
