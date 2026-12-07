import { Button, Panel } from '@cat/ui';
import type { KeyboardEvent, ReactNode } from 'react';
import { isPanelDismissKey } from '../calculator';

export interface WidgetChromeProps {
  /** Called on Escape (ADR-014) or the close control. Without it, no close control is shown. */
  readonly onClose?: () => void;
  /**
   * `true` (default) draws a `@cat/ui` Panel with a title and close control, for a shell slot.
   * `false` draws the content only, for a host that has its own title bar, such as a tool window.
   */
  readonly framed?: boolean;
}

interface WidgetFrameProps extends WidgetChromeProps {
  readonly title: string;
  /** Extra key handling for the whole widget; runs after the Escape check. */
  readonly onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  readonly children: ReactNode;
}

/** Shared chrome for the widgets: Escape closes and never clears (ADR-014). */
export function WidgetFrame({
  title,
  onClose,
  framed = true,
  onKeyDown,
  children,
}: WidgetFrameProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (isPanelDismissKey(e) && onClose) {
      e.preventDefault();
      onClose();
      return;
    }
    onKeyDown?.(e);
  };
  const body = <div className="grid gap-3 p-3">{children}</div>;
  if (!framed) {
    return (
      <section aria-label={title} onKeyDown={handleKeyDown}>
        {body}
      </section>
    );
  }
  return (
    <Panel
      title={title}
      onKeyDown={handleKeyDown}
      actions={
        onClose ? (
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        ) : undefined
      }
    >
      {body}
    </Panel>
  );
}
