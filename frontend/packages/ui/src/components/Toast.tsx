import { Toast as R } from 'radix-ui';
import { X } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { useT } from '../i18n/i18n-context';
import { ToastContext, type ToastOptions } from './toast-context';

interface ToastItem extends ToastOptions {
  id: number;
}

const tones = {
  neutral: 'border-border bg-surface-raised text-text',
  success: 'border-success bg-success-subtle text-text',
  danger: 'border-danger bg-danger-subtle text-text',
} as const;

let nextId = 1;

/**
 * Announces toasts politely (danger toasts assertively), pauses on hover and focus,
 * can be swiped away on touch, and F8 moves focus to the toast region.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const tr = useT();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const show = useCallback((t: ToastOptions) => {
    setToasts((list) => [...list.slice(-2), { ...t, id: nextId++ }]);
  }, []);
  const remove = (id: number) => setToasts((list) => list.filter((t) => t.id !== id));

  return (
    <ToastContext.Provider value={show}>
      <R.Provider swipeDirection="down" label={tr('ui.toast.region')}>
        {children}
        {toasts.map((t) => {
          const tone = t.tone ?? 'neutral';
          return (
            <R.Root
              key={t.id}
              type={tone === 'danger' ? 'foreground' : 'background'}
              duration={t.duration ?? (tone === 'danger' ? 8000 : 5000)}
              onOpenChange={(open) => {
                if (!open) remove(t.id);
              }}
              className={cn(
                'grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1 rounded-lg border p-3 pe-2 shadow-lg animate-in',
                'data-[swipe=move]:translate-y-(--radix-toast-swipe-move-y) data-[swipe=end]:translate-y-(--radix-toast-swipe-end-y)',
                tones[tone],
              )}
            >
              <R.Title className="text-sm font-semibold">{t.title}</R.Title>
              <R.Close
                aria-label={tr('ui.toast.dismiss')}
                className="row-span-2 grid size-control-sm place-items-center rounded-sm text-text-muted hover:bg-hover"
              >
                <X className="size-4" />
              </R.Close>
              {t.description && (
                <R.Description className="text-sm text-text-muted">{t.description}</R.Description>
              )}
              {t.action && (
                <R.Action
                  altText={t.action.label}
                  onClick={t.action.onClick}
                  className="col-start-1 mt-1 h-control-sm justify-self-start rounded-sm px-2 text-sm font-semibold text-primary-text hover:bg-hover"
                >
                  {t.action.label}
                </R.Action>
              )}
            </R.Root>
          );
        })}
        <R.Viewport className="fixed bottom-0 left-1/2 z-[60] m-0 flex w-[min(100vw,24rem)] -translate-x-1/2 list-none flex-col gap-2 p-4 outline-none" />
      </R.Provider>
    </ToastContext.Provider>
  );
}
