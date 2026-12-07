import { BOARD_IMPORT_ACCEPT, type BoardImportResult, type ImportKind } from '@cat/curriculum';
import { Spinner, useToast, type ToastOptions } from '@cat/ui';
import { useState, type ChangeEvent } from 'react';
import { useBoardRuntime } from '../board-runtime';
import { importInputId } from '../ids';

// "PDF document" joins once the server offers PDF import (CR-A5-11 step 2); the Library tab's
// PDF reader (CR-A5-13) imports through `BoardRuntime.importDeps` instead.
const KINDS: readonly ImportKind[] = ['image'];

function outcomeToast(result: BoardImportResult): ToastOptions | null {
  switch (result.status) {
    case 'ready':
      return {
        title: result.kind === 'pdf' ? 'PDF added' : 'Picture added',
        description: `${result.filename} is on the board. Undo removes it.`,
        tone: 'success',
      };
    case 'cancelled':
      return null;
    default:
      // Plain text from the importer or the server: never rendered as markup.
      return {
        title: `${result.filename} wasn’t added`,
        description: result.message,
        tone: 'danger',
      };
  }
}

/**
 * The hidden file inputs behind "Picture from device" (CR-A5-11), opened by id from the catalogue
 * action. Lives in the canvas chunk, so the importer and pdf.js stay out of the main chunk. While
 * a file uploads, a status says so; the outcome is a toast.
 */
export function BoardImportInputs() {
  const { runtime } = useBoardRuntime();
  const toast = useToast();
  const [adding, setAdding] = useState<string | null>(null);

  const onChange = (kind: ImportKind) => async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // Cleared so the same file can be picked again.
    input.value = '';
    if (!file || !runtime) return;
    setAdding(file.name);
    try {
      const shown = outcomeToast(await runtime.importFile(file, kind));
      if (shown) toast(shown);
    } finally {
      setAdding(null);
    }
  };

  return (
    <>
      {KINDS.map((kind) => (
        <input
          key={kind}
          id={importInputId(kind)}
          type="file"
          accept={BOARD_IMPORT_ACCEPT[kind]}
          hidden
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void onChange(kind)(e)}
        />
      ))}
      {adding !== null && (
        <div className="pointer-events-none absolute inset-x-0 top-20 z-30 grid place-items-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm text-text shadow-sm">
            <Spinner size="sm" label={null} />
            <span role="status">Adding {adding}…</span>
          </span>
        </div>
      )}
    </>
  );
}
