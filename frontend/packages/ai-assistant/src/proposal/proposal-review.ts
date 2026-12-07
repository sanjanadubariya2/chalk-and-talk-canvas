/**
 * Preview-before-insert for AI canvas proposals (contract §3.3 of module-boundaries, §7.5).
 *
 * Nothing here mutates a document. The flow is:
 *   1. `reviewProposal` builds a reviewable preview (what each operation does, whether the
 *      board changed, whether it is still valid) for the panel and, later, the ghost layer.
 *   2. The user accepts all or some operations.
 *   3. `buildApplyPlan` re-validates the accepted operations against the *current* document
 *      and returns a plan. Only a `ProposalCanvasPort` (implemented through the engine plugin
 *      API, A2-T3/A6-T3) can apply it, as one transaction and one undo step.
 *
 * Geometry (bounds, ghost rendering, index re-keying) belongs to `@cat/canvas-engine`, so it is
 * the port's job, not this module's.
 */
import type { CanvasElement, RichText } from '@cat/contracts';
import type { CanvasDocumentView } from '../protocol/canvas-view';
import type { CanvasProposal, ProposalOperation } from '../protocol/schemas';
import {
  validateProposalAgainstDocument,
  type ProposalCheck,
  type ProposalIssue,
} from '../validation/proposal-validation';

export interface OperationPreview {
  readonly index: number;
  readonly kind: ProposalOperation['op'];
  /** Plain text, for example `Add text "Step 1. Find a common denominator: 8."`. */
  readonly description: string;
}

export interface ProposalReview {
  readonly proposal: CanvasProposal;
  readonly operations: readonly OperationPreview[];
  /** True when every operation is still valid against the current document. */
  readonly valid: boolean;
  readonly issues: readonly ProposalIssue[];
  /** §7.5: the document revision is newer than the proposal's `baseRevision`. */
  readonly boardChanged: boolean;
}

export interface ApplyPlan {
  readonly proposalId: string;
  readonly pageId: string;
  /** Accepted operations, in proposal order. Insert `index` values must be re-keyed by the engine. */
  readonly operations: readonly ProposalOperation[];
}

export interface DocumentSnapshot {
  readonly document: CanvasDocumentView;
  readonly revision: number;
}

/**
 * What the panel needs from the open board. `createEngineProposalPort` (./engine-port) builds
 * one over the canvas engine (A6-T3); the shell creates it where it mounts the Copilot. Without
 * a port the panel shows the textual preview only and says that placing suggestions on the
 * board is not available yet.
 */
export interface ProposalCanvasPort {
  /** The board open in the editor. */
  readonly boardId: string;
  getSnapshot(): DocumentSnapshot;
  /**
   * Shows the ghost overlay for the operations. Returns a function that removes it. Throws
   * when the engine refuses to draw the batch; nothing is shown then.
   */
  showPreview(plan: ApplyPlan): () => void;
  /**
   * Applies the plan in one engine transaction (one undo step), re-keying insert indexes above
   * the page's current top element while keeping their relative order, then selects the
   * inserted elements. Rejects, with nothing changed, when the engine refuses the batch.
   */
  apply(plan: ApplyPlan): Promise<void>;
}

const MAX_SNIPPET = 60;

export function richTextToPlain(text: RichText | undefined): string {
  if (!text) return '';
  return text.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join(' ');
}

function snippet(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_SNIPPET ? `${flat.slice(0, MAX_SNIPPET - 1)}…` : flat;
}

function describeElement(el: CanvasElement): string {
  switch (el.type) {
    case 'text':
      return `text "${snippet(richTextToPlain(el.text))}"`;
    case 'shape': {
      const label = richTextToPlain(el.label);
      return label ? `${el.shape} "${snippet(label)}"` : el.shape;
    }
    case 'line':
      return el.startArrow !== 'none' || el.endArrow !== 'none' ? 'arrow' : 'line';
    case 'stroke':
      return 'ink stroke';
    default:
      return el.type;
  }
}

export function describeOperation(op: ProposalOperation, doc: CanvasDocumentView): string {
  switch (op.op) {
    case 'insert':
      return `Add ${describeElement(op.element)}`;
    case 'update': {
      const target = doc.elements[op.id];
      const what = target ? describeElement(target) : 'an element that no longer exists';
      return `Change ${what}: ${Object.keys(op.patch).join(', ')}`;
    }
    case 'delete': {
      const target = doc.elements[op.id];
      return `Remove ${target ? describeElement(target) : 'an element that no longer exists'}`;
    }
  }
}

export function reviewProposal(
  proposal: CanvasProposal,
  snapshot: DocumentSnapshot,
  openBoardId: string,
): ProposalReview {
  const issues = validateProposalAgainstDocument(proposal, snapshot.document, { openBoardId });
  return {
    proposal,
    operations: proposal.operations.map((op, index) => ({
      index,
      kind: op.op,
      description: describeOperation(op, snapshot.document),
    })),
    valid: issues.length === 0,
    issues,
    boardChanged: snapshot.revision > proposal.baseRevision,
  };
}

/**
 * Re-validates the accepted operations against the current document (§7.5: "again when the
 * user accepts it"). Partial accept is a user choice; an invalid accepted subset is rejected
 * as a whole, never silently trimmed.
 */
export function buildApplyPlan(
  proposal: CanvasProposal,
  snapshot: DocumentSnapshot,
  openBoardId: string,
  acceptedIndexes: readonly number[] = proposal.operations.map((_, i) => i),
): ProposalCheck<ApplyPlan> {
  const unique = [...new Set(acceptedIndexes)].sort((a, b) => a - b);
  if (unique.length === 0) {
    return { ok: false, issues: [{ path: 'operations', message: 'no operations accepted' }] };
  }
  const issues = validateProposalAgainstDocument(proposal, snapshot.document, {
    openBoardId,
    operationIndexes: unique,
  });
  if (issues.length > 0) return { ok: false, issues };
  const operations = unique.map((i) => proposal.operations[i]).filter((op) => op !== undefined);
  return { ok: true, value: { proposalId: proposal.id, pageId: proposal.pageId, operations } };
}
