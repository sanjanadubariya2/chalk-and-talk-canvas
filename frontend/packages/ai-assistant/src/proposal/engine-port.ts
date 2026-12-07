/**
 * The `ProposalCanvasPort` over the canvas engine (A6-T3, plugin-api.md §7, CR-A6-3).
 *
 * - `getSnapshot` reads the engine's live document and the last server-confirmed revision.
 * - `showPreview` draws the accepted operations as a ghost through `previewOperations`
 *   (`CanvasController`, or the overlay host once overlays can be registered). The ghost is
 *   drawn by the engine: custom elements show as outlines only.
 * - `apply` runs `applyOperations`: one transaction and one undo step, with inserts re-keyed
 *   above the page's top element and then selected. A batch the engine refuses throws its
 *   typed `CommandError`, changes nothing, and comes back here as a `ProposalCanvasError`.
 *
 * The engine re-checks every batch itself (page bounds, schemas, invariants, `LIMITS`), so the
 * port never trusts the proposal more than the engine does.
 */
import {
  CommandError,
  type ElementOperation,
  type EngineCore,
  type PageId,
} from '@cat/canvas-engine';
import type { CanvasDocumentView } from '../protocol/canvas-view';
import type { ProposalOperation } from '../protocol/schemas';
import type { ApplyPlan, DocumentSnapshot, ProposalCanvasPort } from './proposal-review';

/** The undo-history label of a placed suggestion. */
export const PROPOSAL_UNDO_LABEL = 'Copilot suggestion';

/** Draws a ghost of a batch; `CanvasController` and the overlay host both have it. */
export interface OperationPreviewSurface {
  previewOperations(pageId: PageId, operations: readonly ElementOperation[]): () => void;
}

/** Where the last server-confirmed revision comes from; `PersistenceSession` has it. */
export interface RevisionSource {
  getState(): { readonly revision: number };
}

export interface EngineProposalPortOptions {
  /** The engine of the board open in the editor. */
  readonly engine: Pick<EngineCore, 'doc' | 'applyOperations'>;
  readonly preview: OperationPreviewSurface;
  readonly revision: RevisionSource;
  /** Undo-history label; defaults to {@link PROPOSAL_UNDO_LABEL}. */
  readonly label?: string;
}

/** Why the engine would not preview or apply a plan. Nothing on the board was changed. */
export class ProposalCanvasError extends Error {
  constructor(
    /** `rejected`: the engine refused the batch (`CommandError`). `failed`: anything else. */
    readonly reason: 'rejected' | 'failed',
    /** The engine's `CommandError` code, when the engine refused the batch. */
    readonly code: CommandError['code'] | null,
    options: { cause: unknown },
  ) {
    super(
      reason === 'rejected'
        ? `The canvas engine refused the suggestion (${code ?? 'invalid'}).`
        : 'The suggestion could not be placed on the board.',
      options,
    );
    this.name = 'ProposalCanvasError';
  }
}

function toCanvasError(error: unknown): ProposalCanvasError {
  if (error instanceof ProposalCanvasError) return error;
  return error instanceof CommandError
    ? new ProposalCanvasError('rejected', error.code, { cause: error })
    : new ProposalCanvasError('failed', null, { cause: error });
}

// A proposal operation has the engine operation's shape (plugin-api.md §7); this fails to
// compile if the two drift apart.
const asEngineOperations = (
  operations: readonly ProposalOperation[],
): readonly ElementOperation[] => operations;

export function createEngineProposalPort(options: EngineProposalPortOptions): ProposalCanvasPort {
  const { engine, preview, revision } = options;
  const label = options.label ?? PROPOSAL_UNDO_LABEL;
  return {
    get boardId() {
      return engine.doc.boardId;
    },
    getSnapshot(): DocumentSnapshot {
      const document: CanvasDocumentView = engine.doc;
      return { document, revision: revision.getState().revision };
    },
    showPreview(plan: ApplyPlan): () => void {
      try {
        return preview.previewOperations(plan.pageId, asEngineOperations(plan.operations));
      } catch (error) {
        throw toCanvasError(error);
      }
    },
    apply(plan: ApplyPlan): Promise<void> {
      try {
        engine.applyOperations(plan.pageId, asEngineOperations(plan.operations), { label });
        return Promise.resolve();
      } catch (error) {
        return Promise.reject(toCanvasError(error));
      }
    },
  };
}
