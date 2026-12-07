import {
  LIMITS,
  movePage,
  pageAfterDelete,
  pageElementCount,
  type EngineCore,
} from '@cat/canvas-engine';
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  IconButton,
  Icons,
  Input,
} from '@cat/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useBoardUi } from '../board-ui-store';
import { handlesOwnKeys, usePages } from './pages';

const PAGE_LIST_BUTTON_ID = 'page-list-button';

type PageDialog = { kind: 'rename' | 'delete'; pageId: string } | null;

/**
 * Previous, the page list, next and add page (A1-T14). The page list shows every page, and
 * renames, duplicates, moves and deletes the page on screen; each change is one undo step in the
 * engine. `[` and `]` move between pages, except while the teacher is typing or in a dialog.
 */
export function PageControls({ engine }: { engine: EngineCore }) {
  const pages = usePages(engine);
  const listOpen = useBoardUi((s) => s.pageListOpen);
  const setListOpen = useBoardUi((s) => s.setPageListOpen);
  const [dialog, setDialog] = useState<PageDialog>(null);
  // Dialogs open once the menu has handed focus back to its trigger.
  const afterClose = useRef<(() => void) | null>(null);

  const order = pages?.order;
  const index = pages?.index ?? 0;
  const choose = pages?.choose;
  useEffect(() => {
    if (!order || !choose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '[' && e.key !== ']') return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (handlesOwnKeys(e.target)) return;
      const next = order[index + (e.key === '[' ? -1 : 1)];
      if (next === undefined) return;
      e.preventDefault();
      choose(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, index, choose]);

  if (!pages) return null;
  const { current, label } = pages;
  const count = pages.order.length;
  const previous = pages.order[index - 1];
  const next = pages.order[index + 1];
  const full = count >= LIMITS.maxPages;
  const position = `Page ${String(index + 1)} of ${String(count)}`;

  const addPage = () => pages.choose(engine.commands.addPage({}, index + 1));
  const deletePage = (pageId: string) => {
    const after = pageAfterDelete(engine.doc.pageOrder, pageId);
    // Show the neighbour first, so the deleted page is never the one on screen.
    if (after !== null) pages.choose(after);
    engine.commands.deletePage(pageId);
  };

  return (
    <>
      <IconButton
        label="Previous page"
        shortcut="["
        icon={<Icons.ChevronLeft />}
        tooltipSide="top"
        disabled={previous === undefined}
        onClick={() => {
          if (previous !== undefined) pages.choose(previous);
        }}
      />
      <DropdownMenu open={listOpen} onOpenChange={setListOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            id={PAGE_LIST_BUTTON_ID}
            variant="ghost"
            aria-label={`Page list, ${position.toLowerCase()}`}
            className="px-2 tabular-nums"
          >
            <span aria-hidden className="inline-flex items-center gap-1">
              {index + 1} / {count}
              <Icons.ChevronDown />
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          className="max-h-[min(60vh,28rem)] overflow-y-auto"
          onCloseAutoFocus={() => {
            const run = afterClose.current;
            afterClose.current = null;
            if (run) window.setTimeout(run, 0);
          }}
        >
          <DropdownMenuLabel>Pages</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={current} onValueChange={pages.choose}>
            {pages.order.map((pageId) => (
              <DropdownMenuRadioItem key={pageId} value={pageId}>
                {label(pageId)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>This page</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={() =>
              (afterClose.current = () => setDialog({ kind: 'rename', pageId: current }))
            }
          >
            <Icons.Pencil />
            Rename…
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={full}
            onSelect={() => pages.choose(engine.commands.duplicatePage(current))}
          >
            <Icons.Copy />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={previous === undefined}
            onSelect={() => engine.commands.reorderPages(movePage(pages.order, current, index - 1))}
          >
            <Icons.ArrowLeft />
            Move earlier
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={next === undefined}
            onSelect={() => engine.commands.reorderPages(movePage(pages.order, current, index + 1))}
          >
            <Icons.ArrowRight />
            Move later
          </DropdownMenuItem>
          <DropdownMenuItem
            tone="danger"
            disabled={count <= 1}
            onSelect={() => {
              // An empty page goes at once; a page with content asks first. Either way, undo.
              if (pageElementCount(engine.doc, current) === 0) deletePage(current);
              else afterClose.current = () => setDialog({ kind: 'delete', pageId: current });
            }}
          >
            <Icons.Trash2 />
            Delete page
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton
        label="Next page"
        shortcut="]"
        icon={<Icons.ChevronRight />}
        tooltipSide="top"
        disabled={next === undefined}
        onClick={() => {
          if (next !== undefined) pages.choose(next);
        }}
      />
      <IconButton
        label={
          full ? `Add page (a board holds at most ${String(LIMITS.maxPages)} pages)` : 'Add page'
        }
        icon={<Icons.Plus />}
        tooltipSide="top"
        disabled={full}
        onClick={addPage}
      />
      <span aria-live="polite" className="sr-only">
        {`${position}: ${label(current)}`}
      </span>

      <RenamePageDialog
        open={dialog?.kind === 'rename'}
        title={dialog ? (engine.doc.pages[dialog.pageId]?.title ?? '') : ''}
        onClose={() => setDialog(null)}
        onRename={(title) => {
          if (dialog && engine.doc.pages[dialog.pageId]?.title !== title) {
            engine.commands.updatePage(dialog.pageId, { title });
          }
          setDialog(null);
        }}
      />
      <Dialog
        open={dialog?.kind === 'delete'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title="Delete this page?"
        description={
          dialog?.kind === 'delete'
            ? deleteWarning(label(dialog.pageId), engine, dialog.pageId)
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (dialog && engine.doc.pages[dialog.pageId] && engine.doc.pageOrder.length > 1) {
                  deletePage(dialog.pageId);
                }
                setDialog(null);
              }}
            >
              Delete page
            </Button>
          </>
        }
      />
    </>
  );
}

function deleteWarning(name: string, engine: EngineCore, pageId: string): string {
  const n = pageElementCount(engine.doc, pageId);
  const what = n === 1 ? 'the item on it' : `the ${String(n)} items on it`;
  return `“${name}” and ${what} are removed. Undo brings them back.`;
}

function RenamePageDialog({
  open,
  title,
  onClose,
  onRename,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onRename: (title: string) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Rename page"
      size="sm"
    >
      {open && <RenameForm initialValue={title} onCancel={onClose} onRename={onRename} />}
    </Dialog>
  );
}

function RenameForm({
  initialValue,
  onCancel,
  onRename,
}: {
  initialValue: string;
  onCancel: () => void;
  onRename: (title: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onRename(value.trim());
  };
  return (
    <form noValidate onSubmit={submit} className="grid gap-5">
      <Field label="Page name" hint="Leave it empty to show the page number.">
        {(p) => (
          <Input
            {...p}
            value={value}
            maxLength={LIMITS.maxPageTitle}
            autoComplete="off"
            onChange={(e) => setValue(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Rename</Button>
      </div>
    </form>
  );
}
