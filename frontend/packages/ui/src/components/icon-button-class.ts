import { cn } from '../cn';

/** Shared look for icon-only buttons, toolbar buttons and toolbar toggle items. */
export const iconButtonClass = (size: 'control' | 'tool' = 'control') =>
  cn(
    'inline-grid shrink-0 place-items-center rounded-md text-text-muted transition-colors duration-(--cat-duration-fast)',
    'hover:enabled:bg-hover hover:enabled:text-text active:enabled:bg-pressed disabled:cursor-not-allowed disabled:opacity-40',
    // Selected state comes from ARIA, never data-state: a wrapping Tooltip trigger overwrites
    // data-state with its own open/closed value, which hid the active tool in the rail.
    'aria-pressed:bg-primary-subtle aria-pressed:text-primary-text aria-checked:bg-primary-subtle aria-checked:text-primary-text',
    '[&_svg]:size-icon',
    size === 'tool' ? 'size-tool' : 'size-control',
    // 44 × 44 CSS px on touch screens whatever the UI size (ADR-025).
    'pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  );
