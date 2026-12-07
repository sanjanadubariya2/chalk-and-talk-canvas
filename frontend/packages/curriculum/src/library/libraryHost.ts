/**
 * What the shell gives the Library tab. The sidebar slot renders a component with no props
 * (`SidebarSlotContribution`, ADR-023), so the shell passes the open board through this context,
 * the same way it gives the Copilot its `CopilotHost`. The shell owns every value here: server
 * capabilities, the uploader and the engine. This package never touches the engine itself.
 */
import { createContext, useContext } from 'react';
import type { BoardImportDeps } from '../board/boardImport';
import type { InsertOperation } from '../canvas/insertBatch';

/** `importFileIntoBoard` dependencies for the open board, without the per-call options. */
export type LibraryImportDeps = Omit<BoardImportDeps, 'accept' | 'pages' | 'onEvent' | 'signal'>;

/** The open board, as the Library tab needs it. */
export interface LibraryBoardPort {
  /**
   * Dependencies for `importFileIntoBoard` against the board as it is now: the uploader,
   * `capabilities.limits`, the target (current document, current page, the engine's id generator),
   * the visible viewport and, only while `capabilities.features.pdfImport` is true,
   * `pdfLoader: browserPdfLoader`. `null` while the board cannot take inserts, for example while
   * it loads or when it is read-only.
   */
  importDeps(): LibraryImportDeps | null;
  /** Applies a batch as one undo step: `engine.applyOperations(pageId, operations)`. */
  apply(pageId: string, operations: InsertOperation[]): void;
}

export interface LibraryHost {
  /** `capabilities.features.pdfImport`. While false, the PDF reader says "Not available yet". */
  readonly pdfImport: boolean;
  /** The open board, or `null` while no board is open. */
  readonly board: LibraryBoardPort | null;
}

export const LibraryHostContext = createContext<LibraryHost | null>(null);

/** The host, or `null` when the shell has not connected the Library tab. */
export function useLibraryHost(): LibraryHost | null {
  return useContext(LibraryHostContext);
}
