import { Dialog as R } from 'radix-ui';
import { X } from 'lucide-react';
import { useRef, type ReactNode, type RefObject } from 'react';
import { cn } from '../cn';
import { useT } from '../i18n/i18n-context';
import { IconButton } from './IconButton';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Required: names the dialog for assistive technology. */
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Action buttons, right-aligned. Put the primary action last. */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** The element that takes focus when the dialog opens; by default the first focusable one. */
  initialFocusRef?: RefObject<HTMLElement | null>;
}

const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' } as const;

/** Modal dialog: traps focus, closes on Escape, returns focus to the trigger. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
  initialFocusRef,
}: DialogProps) {
  // Controlled dialogs are often opened from elsewhere (a menu item, a shortcut), so Radix has no
  // Trigger to return focus to. Remember what had focus when the dialog opened and restore it.
  const t = useT();
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <R.Root open={open} onOpenChange={onOpenChange}>
      <R.Portal>
        <R.Overlay className="fixed inset-0 z-50 bg-overlay animate-in" />
        <R.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={(e) => {
            returnFocus.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            const initial = initialFocusRef?.current;
            if (initial) {
              e.preventDefault();
              initial.focus();
            }
          }}
          onCloseAutoFocus={(e) => {
            const el = returnFocus.current;
            if (el?.isConnected) {
              e.preventDefault();
              el.focus();
            }
          }}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-auto',
            'rounded-xl border border-border bg-surface-raised p-6 shadow-lg animate-in',
            widths[size],
          )}
        >
          <div className="flex items-start gap-4">
            <div className="grid min-w-0 flex-1 gap-1">
              <R.Title className="font-heading text-lg font-bold text-text">{title}</R.Title>
              {description && (
                <R.Description className="text-sm text-text-muted">{description}</R.Description>
              )}
            </div>
            <R.Close asChild>
              <IconButton
                label={t('ui.dialog.close')}
                icon={<X />}
                tooltip={false}
                className="-mt-1 -me-2"
              />
            </R.Close>
          </div>
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
        </R.Content>
      </R.Portal>
    </R.Root>
  );
}
