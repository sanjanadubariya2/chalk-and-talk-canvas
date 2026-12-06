import { Tooltip as R } from 'radix-ui';
import type { ReactElement, ReactNode } from 'react';

export interface TooltipProps {
  content: ReactNode;
  /** Keyboard shortcut shown after the content, for example "P" or "Ctrl Z". */
  shortcut?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: ReactElement;
}

/** Shows on hover and on keyboard focus. Needs a <TooltipProvider> above it (apps/web mounts one). */
export function Tooltip({ content, shortcut, side = 'bottom', children }: TooltipProps) {
  return (
    <R.Root>
      <R.Trigger asChild>{children}</R.Trigger>
      <R.Portal>
        <R.Content
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className="z-50 flex items-center gap-2 rounded-sm bg-text px-2 py-1 text-xs font-medium text-surface shadow-md animate-in"
        >
          {content}
          {shortcut && <kbd className="font-sans text-[0.9em] opacity-70">{shortcut}</kbd>}
        </R.Content>
      </R.Portal>
    </R.Root>
  );
}

export function TooltipProvider({
  children,
  delayDuration = 400,
}: {
  children: ReactNode;
  delayDuration?: number;
}) {
  return <R.Provider delayDuration={delayDuration}>{children}</R.Provider>;
}
