import { createContext, useContext } from 'react';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastOptions {
  /** Short outcome, for example "Board deleted". */
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Optional single action, for example Undo. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds; defaults to 5000 (danger toasts stay 8000 so they can be read). */
  duration?: number;
}

export type ShowToast = (toast: ToastOptions) => void;

export const ToastContext = createContext<ShowToast | null>(null);

/** Returns a function that shows a toast. Needs <ToastProvider> above (apps/web mounts it). */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}
