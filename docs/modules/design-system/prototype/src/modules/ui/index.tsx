/**
 * Prototype of @cat/ui: the primitives every module composes.
 * In production (A1-T2) these become the package's public API. Feature packages never import Radix directly (ADR-011).
 */
import * as RDialog from '@radix-ui/react-dialog';
import * as RMenu from '@radix-ui/react-dropdown-menu';
import * as RPopover from '@radix-ui/react-popover';
import * as RTooltip from '@radix-ui/react-tooltip';
import { X } from 'lucide-react';
import {
  createContext, forwardRef, useCallback, useContext, useEffect, useRef, useState,
  type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode,
} from 'react';

export * as Tabs from '@radix-ui/react-tabs';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, className, children, type = 'button', ...rest }, ref,
) {
  return (
    <button ref={ref} type={type} className={cx('btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, className)} {...rest}>
      {icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;           // required accessible name, also the tooltip
  shortcut?: string;
  active?: boolean;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
}
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, shortcut, active, tooltipSide = 'bottom', className, children, type = 'button', ...rest }, ref,
) {
  const btn = (
    <button ref={ref} type={type} aria-label={label} data-active={active ? 'true' : undefined}
      className={cx('icon-btn', className)} {...rest}>
      {children}
    </button>
  );
  return <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>{btn}</Tooltip>;
});

export function Tooltip({ content, shortcut, side = 'bottom', children }: { content: string; shortcut?: string; side?: 'top' | 'right' | 'bottom' | 'left'; children: ReactNode }) {
  return (
    <RTooltip.Root delayDuration={350}>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content side={side} sideOffset={8}
          className="z-[45] rounded-sm bg-ink px-2 py-1 text-xs font-semibold text-bg shadow-md flex items-center gap-2">
          {content}
          {shortcut && <span className="font-mono opacity-75">{shortcut}</span>}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}
export const TooltipProvider = RTooltip.Provider;

export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Dialog ---------- */
export function Dialog({ open, onOpenChange, title, description, children, footer, size = 'md' }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children?: ReactNode; footer?: ReactNode; size?: 'md' | 'lg';
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 bg-scrim fade-in" style={{ zIndex: 50 }} />
        <RDialog.Content
          className={cx('fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-32px)] max-h-[calc(100dvh-32px)] overflow-auto',
            'bg-surface rounded-xl shadow-lg border border-line p-6 grid gap-5 fade-in', size === 'lg' ? 'max-w-[760px]' : 'max-w-[480px]')}
          style={{ zIndex: 51 }}>
          <div className="flex items-start gap-4">
            <div className="grid gap-1 flex-1 min-w-0">
              <RDialog.Title className="font-display text-xl font-semibold">{title}</RDialog.Title>
              {description ? <RDialog.Description className="text-sm text-ink-2">{description}</RDialog.Description>
                : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close asChild><button className="icon-btn -mr-2 -mt-1" aria-label="Close"><X /></button></RDialog.Close>
          </div>
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/* ---------- Menu ---------- */
export const Menu = {
  Root: RMenu.Root,
  Trigger: RMenu.Trigger,
  Content: forwardRef<HTMLDivElement, RMenu.DropdownMenuContentProps>(function MenuContent({ className, ...p }, ref) {
    return (
      <RMenu.Portal>
        <RMenu.Content ref={ref} sideOffset={6} align="end" className={cx('popover p-1 min-w-[220px] fade-in', className)} {...p} />
      </RMenu.Portal>
    );
  }),
  Item: forwardRef<HTMLDivElement, RMenu.DropdownMenuItemProps>(function MenuItem({ className, ...p }, ref) {
    return <RMenu.Item ref={ref} className={cx('menu-item', className)} {...p} />;
  }),
  Label: ({ children }: { children: ReactNode }) => <RMenu.Label className="menu-label">{children}</RMenu.Label>,
  Separator: () => <RMenu.Separator className="menu-sep" />,
  RadioGroup: RMenu.RadioGroup,
  RadioItem: forwardRef<HTMLDivElement, RMenu.DropdownMenuRadioItemProps>(function MenuRadio({ className, children, ...p }, ref) {
    return (
      <RMenu.RadioItem ref={ref} className={cx('menu-item', className)} {...p}>
        <span className="w-4 grid place-items-center"><RMenu.ItemIndicator><span className="block w-2 h-2 rounded-full bg-primary" /></RMenu.ItemIndicator></span>
        {children}
      </RMenu.RadioItem>
    );
  }),
};

export const Popover = {
  Root: RPopover.Root,
  Trigger: RPopover.Trigger,
  Anchor: RPopover.Anchor,
  Close: RPopover.Close,
  Content: forwardRef<HTMLDivElement, RPopover.PopoverContentProps>(function PopContent({ className, ...p }, ref) {
    return (
      <RPopover.Portal>
        <RPopover.Content ref={ref} sideOffset={8} collisionPadding={12} className={cx('popover p-3 fade-in', className)} {...p} />
      </RPopover.Portal>
    );
  }),
};

/* ---------- Panel: the side panel / bottom sheet frame used by every board.sidebar.right contribution ---------- */
export function Panel({ title, icon, actions, onClose, children, footer, subtitle }: {
  title: string; icon?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; onClose?: () => void; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col h-full min-h-0 bg-surface">
      <header className="flex items-center gap-2 px-4 min-h-[56px] border-b border-line flex-none">
        {icon && <span className="text-primary [&>svg]:w-5 [&>svg]:h-5">{icon}</span>}
        <div className="flex-1 min-w-0">
          <h2 className="text-md font-semibold truncate">{title}</h2>
          {subtitle && <div className="text-xs text-ink-3 truncate">{subtitle}</div>}
        </div>
        {actions}
        {onClose && <IconButton label="Close panel" shortcut="Esc" onClick={onClose}><X /></IconButton>}
      </header>
      <div className="flex-1 min-h-0 overflow-auto scroll-thin">{children}</div>
      {footer && <footer className="flex-none border-t border-line p-3">{footer}</footer>}
    </section>
  );
}

/* ---------- Toolbar with roving focus (arrow keys move between buttons) ---------- */
export function Toolbar({ label, orientation = 'horizontal', className, children }: {
  label: string; orientation?: 'horizontal' | 'vertical'; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = orientation === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (!keys.includes(e.key) && e.key !== 'Home' && e.key !== 'End') return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === keys[1] ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };
  return (
    <div ref={ref} role="toolbar" aria-label={label} aria-orientation={orientation} onKeyDown={onKeyDown} className={className}>
      {children}
    </div>
  );
}

/* ---------- Empty state ---------- */
export function EmptyState({ icon, title, body, action, tone = 'neutral' }: {
  icon: ReactNode; title: string; body: ReactNode; action?: ReactNode; tone?: 'neutral' | 'unavailable';
}) {
  return (
    <div className="grid justify-items-center text-center gap-3 px-6 py-10 max-w-md mx-auto">
      <div className={cx('w-14 h-14 rounded-lg grid place-items-center [&>svg]:w-7 [&>svg]:h-7',
        tone === 'unavailable' ? 'bg-warning-soft text-warning' : 'bg-primary-soft text-primary')}>{icon}</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="text-sm text-ink-2">{body}</div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function ProtoTag({ children = 'Prototype data' }: { children?: ReactNode }) {
  return <span className="proto-tag">{children}</span>;
}

/* ---------- Toasts ---------- */
interface ToastItem { id: number; message: string; tone: 'neutral' | 'success' | 'danger' }
const ToastCtx = createContext<(m: string, tone?: ToastItem['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, tone: ToastItem['tone'] = 'neutral') => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 3600);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="fixed left-1/2 -translate-x-1/2 bottom-24 grid gap-2 justify-items-center pointer-events-none" style={{ zIndex: 60 }}>
        {items.map((t) => (
          <div key={t.id} className={cx('slide-in-up pointer-events-auto rounded-md px-4 py-2.5 text-sm font-semibold shadow-lg border flex items-center gap-2',
            t.tone === 'danger' ? 'bg-danger-soft text-danger border-danger' : 'bg-ink text-bg border-transparent')}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Media hooks ---------- */
export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}
