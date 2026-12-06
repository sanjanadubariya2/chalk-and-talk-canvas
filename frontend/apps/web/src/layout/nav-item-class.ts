import { cn } from '@cat/ui';

/**
 * Main navigation item. From 768 px it sits in the top bar; below, the same item becomes a
 * bottom tab within thumb reach (ADR-025). Targets stay at least 44 px on touch.
 */
export const navItemClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors',
    'h-control pointer-coarse:min-h-11 [&_svg]:size-icon [&_svg]:shrink-0',
    'max-md:h-auto max-md:min-h-14 max-md:min-w-16 max-md:flex-col max-md:gap-0.5 max-md:py-1.5 max-md:text-xs',
    isActive
      ? 'bg-primary-subtle text-primary-text'
      : 'text-text-muted hover:bg-hover hover:text-text active:bg-pressed',
  );
