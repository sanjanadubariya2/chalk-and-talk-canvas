/**
 * CanvasProposal validation (contract §7.4, §7.5, §9.10).
 *
 * Two stages, both all-or-nothing (a failing proposal is rejected as a whole):
 * - `parseProposal`: structure and document-independent rules, run when the proposal arrives.
 * - `validateProposalAgainstDocument`: rules that need the live document, run when the preview
 *   is built and again at the moment the user accepts.
 */
import { ElementSchema, LIMITS as CANVAS_LIMITS, type CanvasElement } from '@cat/contracts';
import {
  ELEMENT_KEYS,
  OPTIONAL_ELEMENT_KEYS,
  type CanvasDocumentView,
} from '../protocol/canvas-view';
import {
  CanvasProposalSchema,
  INTENT_PROPOSAL_RULES,
  LIMITS,
  type AiIntent,
  type CanvasProposal,
} from '../protocol/schemas';

export interface ProposalIssue {
  /** JSON-path-like location, for example `operations[2].element.color`. */
  readonly path: string;
  readonly message: string;
}

export type ProposalCheck<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly ProposalIssue[] };

/** §7.2: what an AI proposal may insert. */
export const AI_INSERT_ALLOWED_TYPES: ReadonlySet<string> = new Set(['text', 'shape', 'line']);
export const AI_INSERT_ALLOWED_SHAPES: ReadonlySet<string> = new Set([
  'rectangle',
  'ellipse',
  'triangle',
  'diamond',
]);

/** Contract §7.1 (revision 3, R1). */
export const MAX_PROPOSALS_PER_MESSAGE = 1;

const FORBIDDEN_PATCH_KEYS = ['id', 'type', 'pageId'] as const;

function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, part) => {
    if (typeof part === 'number') return `${acc}[${part}]`;
    const key = String(part);
    return acc === '' ? key : `${acc}.${key}`;
  }, '');
}

function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

export interface ParseProposalOptions {
  /** The intent of the USER message that produced the proposal (rule 8). */
  readonly intent?: AiIntent;
  /** How many valid proposals this reply already contained (rule 8). */
  readonly priorProposalCount?: number;
}

/** Structure plus §7.5 rules 1, 3, 4 (document-independent parts), the patch key rule of §7.4, and rule 8. */
export function parseProposal(
  raw: unknown,
  options: ParseProposalOptions = {},
): ProposalCheck<CanvasProposal> {
  const issues: ProposalIssue[] = [];

  if (raw !== null && typeof raw === 'object' && byteLength(raw) > LIMITS.proposalMaxBytes) {
    return { ok: false, issues: [{ path: '', message: 'proposal is larger than 256 KiB' }] };
  }

  const parsed = CanvasProposalSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ path: formatPath(i.path), message: i.message })),
    };
  }
  const proposal = parsed.data;

  // Rule 3: each element ID at most once.
  const seen = new Set<string>();
  proposal.operations.forEach((op, i) => {
    const id = op.op === 'insert' ? op.element.id : op.id;
    if (seen.has(id)) {
      issues.push({
        path: `operations[${i}]`,
        message: `element ${id} appears in more than one operation`,
      });
    }
    seen.add(id);
  });

  proposal.operations.forEach((op, i) => {
    const at = `operations[${i}]`;
    if (op.op === 'insert') {
      const el = op.element;
      // Rule 4.
      if (el.pageId !== proposal.pageId) {
        issues.push({
          path: `${at}.element.pageId`,
          message: 'element is not on the proposal page',
        });
      }
      if (!AI_INSERT_ALLOWED_TYPES.has(el.type)) {
        issues.push({
          path: `${at}.element.type`,
          message: `"${el.type}" may not be inserted by the assistant`,
        });
      }
      if (el.type === 'shape' && !AI_INSERT_ALLOWED_SHAPES.has(el.shape)) {
        issues.push({
          path: `${at}.element.shape`,
          message: `"${el.shape}" may not be inserted by the assistant`,
        });
      }
      if (el.locked)
        issues.push({
          path: `${at}.element.locked`,
          message: 'inserted elements must not be locked',
        });
      if (el.groupId !== undefined) {
        issues.push({
          path: `${at}.element.groupId`,
          message: 'inserted elements must not be grouped',
        });
      }
      if (Math.abs(el.x) > LIMITS.coordinateMaxAbs || Math.abs(el.y) > LIMITS.coordinateMaxAbs) {
        issues.push({ path: `${at}.element`, message: 'position is out of range' });
      }
    } else if (op.op === 'update') {
      for (const key of FORBIDDEN_PATCH_KEYS) {
        if (key in op.patch)
          issues.push({ path: `${at}.patch.${key}`, message: `"${key}" cannot be changed` });
      }
    }
  });

  // Rule 8: at most one proposal per message (revision 3, R1), and the per-intent rules.
  if ((options.priorProposalCount ?? 0) >= MAX_PROPOSALS_PER_MESSAGE) {
    issues.push({ path: '', message: 'a message may contain at most one proposal' });
  } else if (options.intent) {
    const rule = INTENT_PROPOSAL_RULES[options.intent];
    if ((options.priorProposalCount ?? 0) >= rule.maxProposals) {
      issues.push({ path: '', message: `too many proposals for ${options.intent}` });
    } else if (proposal.operations.length > rule.maxOperations) {
      issues.push({
        path: 'operations',
        message: `more than ${rule.maxOperations} operations for ${options.intent}`,
      });
    }
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: proposal };
}

/** Applies an `update` patch with the §7.4 null semantics. Returns the merged (unvalidated) element. */
export function mergePatch(
  target: CanvasElement,
  patch: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const removed = new Set(
    Object.entries(patch)
      .filter(([key, value]) => value === null && OPTIONAL_ELEMENT_KEYS.has(key))
      .map(([key]) => key),
  );
  return Object.fromEntries(
    Object.entries({ ...target, ...patch }).filter(([key]) => !removed.has(key)),
  );
}

export interface DocumentCheckOptions {
  /** The board open in the editor (rule 2). */
  readonly openBoardId: string;
  /** Restrict the check to these operation indexes (partial accept). Defaults to all. */
  readonly operationIndexes?: readonly number[];
}

/** §7.5 rules 2, 4 (ID not in document), 5, 6 and the page element limit of rule 7. */
export function validateProposalAgainstDocument(
  proposal: CanvasProposal,
  doc: CanvasDocumentView,
  options: DocumentCheckOptions,
): readonly ProposalIssue[] {
  const issues: ProposalIssue[] = [];

  if (proposal.boardId !== options.openBoardId || doc.boardId !== options.openBoardId) {
    issues.push({ path: 'boardId', message: 'proposal is for a different board' });
  }
  if (!(proposal.pageId in doc.pages)) {
    issues.push({ path: 'pageId', message: 'page no longer exists' });
  }

  const indexes = options.operationIndexes ?? proposal.operations.map((_, i) => i);
  let inserts = 0;
  let deletes = 0;

  for (const i of indexes) {
    const op = proposal.operations[i];
    const at = `operations[${i}]`;
    if (!op) {
      issues.push({ path: at, message: 'no such operation' });
      continue;
    }
    if (op.op === 'insert') {
      inserts++;
      if (op.element.id in doc.elements) {
        issues.push({
          path: `${at}.element.id`,
          message: 'an element with this ID already exists',
        });
      }
      continue;
    }
    const target = doc.elements[op.id];
    if (!target) {
      issues.push({ path: `${at}.id`, message: 'target element no longer exists' });
      continue;
    }
    if (target.pageId !== proposal.pageId) {
      issues.push({ path: `${at}.id`, message: 'target element is on another page' });
    }
    if (target.locked) issues.push({ path: `${at}.id`, message: 'target element is locked' });

    if (op.op === 'delete') {
      deletes++;
      continue;
    }
    const allowedKeys = ELEMENT_KEYS[target.type];
    for (const key of Object.keys(op.patch)) {
      if (!allowedKeys.has(key)) {
        issues.push({
          path: `${at}.patch.${key}`,
          message: `"${key}" does not exist on ${target.type} elements`,
        });
      }
    }
    const merged = ElementSchema.safeParse(mergePatch(target, op.patch));
    if (!merged.success) {
      for (const issue of merged.error.issues) {
        issues.push({ path: `${at}.patch.${formatPath(issue.path)}`, message: issue.message });
      }
    }
  }

  const onPage = Object.values(doc.elements).filter((e) => e.pageId === proposal.pageId).length;
  if (onPage + inserts - deletes > CANVAS_LIMITS.maxElementsPerPage) {
    issues.push({ path: 'operations', message: 'the page would exceed 10,000 elements' });
  }

  return issues;
}
