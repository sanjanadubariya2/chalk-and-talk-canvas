import type { ComponentType } from 'react';

/**
 * Board overlay extension point (CR-A4-7, module-boundaries §3.2, approved 2026-12-07): a
 * screen-space layer over the board viewport. The shell mounts at most one at a time, above the
 * canvas and its overlays and below the shell chrome, in a `pointer-events: none` container with
 * exactly the viewport's box. Overlays turn pointer events on only for their own parts.
 */
export interface BoardOverlayProps {
  /** Board viewport size in CSS px; updated on resize. */
  readonly width: number;
  readonly height: number;
  /** Asks the shell to unmount the overlay. */
  onClose(): void;
  /** Gives keyboard focus back to the board. */
  focusBoard(): void;
  /** The user prefers reduced motion: no animated transitions. */
  readonly reducedMotion: boolean;
}

export interface BoardOverlayContribution {
  /** The `TOOL_CATALOGUE` id. */
  readonly id: string;
  readonly title: string;
  readonly Component: ComponentType<BoardOverlayProps>;
}
