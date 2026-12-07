import { IconButton, Icons, cn } from '@cat/ui';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { idsAfterDrop, idsAfterMove } from '../order';

export interface ReorderItem {
  id: string;
  /** Accessible name of the item, used in button labels and announcements. */
  label: string;
}

export interface ReorderListProps<T extends ReorderItem> {
  items: readonly T[];
  /** Accessible name of the list, for example "Units". */
  label: string;
  /** Word for one item in button labels, for example "unit". */
  noun: string;
  /** Called with the full new order and the moved item. */
  onReorder: (ids: string[], moved: T, index: number) => void;
  renderItem: (item: T, index: number) => ReactNode;
  className?: string;
}

type Control = 'up' | 'down';

/**
 * A list that can be reordered by dragging an item, with its Move up/down buttons, or with
 * Alt+Up/Alt+Down while focus is inside the item. Focus follows the moved item. Lists can nest:
 * a drag belongs to the innermost list it started in.
 */
export function ReorderList<T extends ReorderItem>({
  items,
  label,
  noun,
  onReorder,
  renderItem,
  className,
}: ReorderListProps<T>) {
  const listRef = useRef<HTMLOListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** Where focus goes once the moved item is rendered at its new index. */
  const refocus = useRef<{ id: string; index: number; control: Control } | null>(null);
  const ids = items.map((item) => item.id);

  useLayoutEffect(() => {
    const target = refocus.current;
    const list = listRef.current;
    // The optimistic order lands a moment after the move; wait for it.
    if (!target || !list || ids.indexOf(target.id) !== target.index) return;
    refocus.current = null;
    const row = [...list.children].find(
      (child) => child instanceof HTMLElement && child.dataset['reorderId'] === target.id,
    );
    if (!(row instanceof HTMLElement)) return;
    const control = (name: Control) =>
      row.querySelector<HTMLButtonElement>(
        `:scope > div:first-child [data-reorder-control="${name}"]`,
      );
    const preferred = control(target.control);
    // Moved to the top or bottom: that button is now disabled, so focus the other one.
    const other = control(target.control === 'up' ? 'down' : 'up');
    (preferred && !preferred.disabled ? preferred : other)?.focus();
  });

  function move(item: T, delta: number, control: Control) {
    const next = idsAfterMove(ids, item.id, delta);
    if (!next) return;
    const index = next.indexOf(item.id);
    refocus.current = { id: item.id, index, control };
    onReorder(next, item, index);
  }

  function onKeyDown(event: KeyboardEvent, item: T) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    // The innermost list handles it; an outer list must not move the parent item too.
    event.preventDefault();
    event.stopPropagation();
    const up = event.key === 'ArrowUp';
    move(item, up ? -1 : 1, up ? 'up' : 'down');
  }

  return (
    <ol ref={listRef} aria-label={label} className={cn('grid gap-2', className)}>
      {items.map((item, index) => (
        <li
          key={item.id}
          data-reorder-id={item.id}
          draggable
          onKeyDown={(event) => onKeyDown(event, item)}
          onDragStart={(event) => {
            event.stopPropagation();
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', item.label);
            setDragging(item.id);
          }}
          onDragEnd={(event) => {
            event.stopPropagation();
            setDragging(null);
            setOver(null);
          }}
          onDragOver={(event) => {
            if (!dragging) return; // not this list's drag: let an outer list handle it
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            setOver(item.id);
          }}
          onDragLeave={() => setOver((current) => (current === item.id ? null : current))}
          onDrop={(event) => {
            const from = dragging;
            if (!from) return;
            event.preventDefault();
            event.stopPropagation();
            setDragging(null);
            setOver(null);
            const next = idsAfterDrop(ids, from, item.id);
            const moved = items.find((candidate) => candidate.id === from);
            if (next && moved) onReorder(next, moved, next.indexOf(from));
          }}
          className={cn(
            'flex items-start gap-2 rounded-lg border border-border bg-surface-raised p-2',
            dragging === item.id && 'opacity-60',
            over === item.id && dragging !== item.id && 'border-primary ring-2 ring-primary-subtle',
          )}
        >
          <div className="flex shrink-0 flex-col items-center">
            <Icons.GripVertical aria-hidden className="my-1 size-4 cursor-grab text-text-subtle" />
            <IconButton
              data-reorder-control="up"
              label={`Move ${noun} ${item.label} up`}
              shortcut="Alt+↑"
              icon={<Icons.ChevronUp aria-hidden />}
              disabled={index === 0}
              onClick={() => move(item, -1, 'up')}
            />
            <IconButton
              data-reorder-control="down"
              label={`Move ${noun} ${item.label} down`}
              shortcut="Alt+↓"
              icon={<Icons.ChevronDown aria-hidden />}
              disabled={index === items.length - 1}
              onClick={() => move(item, 1, 'down')}
            />
          </div>
          <div className="min-w-0 flex-1">{renderItem(item, index)}</div>
        </li>
      ))}
    </ol>
  );
}
