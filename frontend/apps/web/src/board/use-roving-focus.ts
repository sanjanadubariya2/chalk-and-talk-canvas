import { useState, type FocusEvent, type KeyboardEvent } from 'react';

/**
 * Roving tab index for a toolbar (WAI-ARIA toolbar pattern): the toolbar is one tab stop, the
 * arrow keys move between its items (both axes, wrapping), and Home and End jump to the ends.
 * Items stay focusable when `aria-disabled`, so their explanation can be reached.
 */
export function useRovingFocus(ids: readonly string[]) {
  const [active, setActive] = useState<string | null>(null);
  const current = active !== null && ids.includes(active) ? active : (ids[0] ?? null);

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-roving-id]'));
    const index = items.findIndex((el) => el === document.activeElement);
    if (index < 0) return;
    let next: number;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        next = (index + 1) % items.length;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        next = (index - 1 + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    items[next]?.focus();
  }

  function itemProps(id: string) {
    return {
      'data-roving-id': id,
      tabIndex: id === current ? 0 : -1,
      onFocus: (e: FocusEvent<HTMLElement>) => {
        if (e.currentTarget === e.target) setActive(id);
      },
    };
  }

  return { onKeyDown, itemProps };
}
