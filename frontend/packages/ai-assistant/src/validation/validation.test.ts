import { describe, expect, it } from 'vitest';
import type { CanvasProposal } from '../protocol/schemas';
import {
  BOARD_ID,
  PAGE_2_ID,
  PAGE_ID,
  STROKE_ID,
  TEXT_ID,
  baseDocument,
  fixtureJson,
  fixtureNames,
} from '../test-support/fixtures';
import { parseProposal, validateProposalAgainstDocument } from './proposal-validation';
import {
  validateCreateConversationRequest,
  validatePostMessageRequest,
} from './request-validation';

const without = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

const valid = (name: string) => {
  const r = parseProposal(fixtureJson(name));
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
};

describe('validatePostMessageRequest', () => {
  it('accepts and trims a valid request', () => {
    const req = { ...(fixtureJson('post-message.request.explain') as object), text: '  Why?  ' };
    const r = validatePostMessageRequest(req);
    expect(r.ok && r.value.text).toBe('Why?');
  });

  it('returns user-facing field errors', () => {
    const r = validatePostMessageRequest({
      ...(fixtureJson('post-message.request.explain') as object),
      text: '',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.failure.fieldErrors).toEqual([{ field: 'text', message: 'Type a message first.' }]);
      expect(r.failure.userMessage).toBe('Type a message first.');
    }
  });

  it('rejects questionCount on a mind map (contract fixture)', () => {
    const r = validatePostMessageRequest(
      fixtureJson('post-message.request.invalid.question-count-wrong-intent'),
    );
    expect(!r.ok && r.failure.fieldErrors[0]?.field).toBe('options.questionCount');
  });

  it('explains a too-large selection', () => {
    const base = fixtureJson('post-message.request.explain') as { context: object };
    const ids = Array.from({ length: 201 }, () => crypto.randomUUID());
    const r = validatePostMessageRequest({
      ...base,
      context: { ...base.context, selectedElementIds: ids },
    });
    expect(!r.ok && r.failure.userMessage).toMatch(/at most 200 selected items/);
  });

  it('validates create-conversation titles', () => {
    expect(validateCreateConversationRequest({ boardId: BOARD_ID, title: '  ' }).ok).toBe(false);
    const r = validateCreateConversationRequest({ boardId: BOARD_ID, title: ' Fractions ' });
    expect(r.ok && r.value.title).toBe('Fractions');
  });
});

describe('parseProposal (structural, §7.5 rules 1, 3, 4, 8)', () => {
  it.each(fixtureNames().filter((n) => n.startsWith('proposal.') && !n.includes('.invalid.')))(
    'accepts %s',
    (name: string) => {
      expect(parseProposal(fixtureJson(name)).ok).toBe(true);
    },
  );

  it.each([
    ['proposal.invalid.bad-colour', 'operations[0].element.color'],
    ['proposal.invalid.patch-changes-type', 'operations[0].patch.type'],
    ['proposal.invalid.page-mismatch', 'operations[0].element.pageId'],
    ['proposal.invalid.disallowed-type', 'operations[0].element.type'],
  ])('rejects %s at %s', (name: string, path: string) => {
    const r = parseProposal(fixtureJson(name));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.path)).toContain(path);
  });

  it('rejects duplicate element IDs, locked or grouped inserts, and disallowed shapes', () => {
    const p = fixtureJson('proposal.table') as CanvasProposal;
    const [first] = p.operations;
    if (first?.op !== 'insert') throw new Error('fixture changed');
    const withOps = (ops: unknown[]) => parseProposal({ ...p, operations: ops }).ok;
    expect(withOps([first, first])).toBe(false);
    expect(withOps([{ ...first, element: { ...first.element, locked: true } }])).toBe(false);
    expect(withOps([{ ...first, element: { ...first.element, groupId: TEXT_ID } }])).toBe(false);
    const shape = p.operations[1];
    if (shape?.op !== 'insert') throw new Error('fixture changed');
    expect(withOps([{ ...shape, element: { ...shape.element, shape: 'star' } }])).toBe(false);
  });

  it('rejects oversized and empty proposals', () => {
    const p = fixtureJson('proposal.table') as CanvasProposal;
    expect(parseProposal({ ...p, operations: [] }).ok).toBe(false);
    expect(parseProposal({ ...p, summary: 'x'.repeat(300_000) }).ok).toBe(false);
  });

  it('enforces per-intent operation caps and proposal counts', () => {
    const table = fixtureJson('proposal.table');
    expect(parseProposal(table, { intent: 'TABLE' }).ok).toBe(true);
    expect(parseProposal(table, { intent: 'SUMMARIZE' }).ok).toBe(false);
    expect(parseProposal(table, { intent: 'TABLE', priorProposalCount: 1 }).ok).toBe(false);
  });
});

describe('validateProposalAgainstDocument (§7.5 rules 2, 4–7)', () => {
  const doc = baseDocument();
  const opts = { openBoardId: BOARD_ID };

  it('accepts the valid fixtures against the base document', () => {
    for (const name of [
      'proposal.worked-example',
      'proposal.mind-map',
      'proposal.table',
      'proposal.update-delete',
    ]) {
      expect(validateProposalAgainstDocument(valid(name), doc, opts)).toEqual([]);
    }
  });

  it('rejects a proposal for another board or a missing page', () => {
    const p = valid('proposal.table');
    expect(
      validateProposalAgainstDocument(p, doc, { openBoardId: crypto.randomUUID() })[0]?.path,
    ).toBe('boardId');
    const noPage = { ...doc, pages: { [PAGE_2_ID]: { id: PAGE_2_ID } } };
    expect(validateProposalAgainstDocument(p, noPage, opts).map((i) => i.path)).toContain('pageId');
  });

  it('rejects inserts whose IDs already exist', () => {
    const p = valid('proposal.table');
    const first = p.operations[0];
    if (first?.op !== 'insert') throw new Error('fixture changed');
    const clash = {
      ...doc,
      elements: { ...doc.elements, [first.element.id]: { ...first.element } },
    };
    expect(validateProposalAgainstDocument(p, clash, opts)[0]?.message).toMatch(/already exists/);
  });

  it('rejects updates and deletes of missing, locked or other-page targets', () => {
    const p = valid('proposal.update-delete');
    const text = doc.elements[TEXT_ID];
    const stroke = doc.elements[STROKE_ID];
    if (!text || !stroke) throw new Error('fixture changed');
    const locked = { ...doc, elements: { ...doc.elements, [TEXT_ID]: { ...text, locked: true } } };
    expect(validateProposalAgainstDocument(p, locked, opts)[0]?.message).toBe(
      'target element is locked',
    );
    const moved = {
      ...doc,
      elements: { ...doc.elements, [STROKE_ID]: { ...stroke, pageId: PAGE_2_ID } },
    };
    expect(validateProposalAgainstDocument(p, moved, opts)[0]?.message).toBe(
      'target element is on another page',
    );
    const rest = without(doc.elements, STROKE_ID);
    expect(validateProposalAgainstDocument(p, { ...doc, elements: rest }, opts)[0]?.message).toBe(
      'target element no longer exists',
    );
  });

  it('rejects patches with keys the target type does not have, or that break the element', () => {
    const p = valid('proposal.update-delete');
    const patched = (patch: Record<string, unknown>): CanvasProposal => ({
      ...p,
      operations: [{ op: 'update', id: TEXT_ID, patch }],
    });
    expect(validateProposalAgainstDocument(patched({ shape: 'ellipse' }), doc, opts)[0]?.path).toBe(
      'operations[0].patch.shape',
    );
    expect(validateProposalAgainstDocument(patched({ fontSize: 2 }), doc, opts)).not.toEqual([]);
    expect(validateProposalAgainstDocument(patched({ width: null }), doc, opts)).toEqual([]);
  });

  it('checks only the accepted operations on partial accept', () => {
    const p = valid('proposal.update-delete');
    const rest = without(doc.elements, STROKE_ID);
    const missingStroke = { ...doc, elements: rest };
    expect(
      validateProposalAgainstDocument(p, missingStroke, { ...opts, operationIndexes: [0] }),
    ).toEqual([]);
    expect(
      validateProposalAgainstDocument(p, missingStroke, { ...opts, operationIndexes: [1] }),
    ).not.toEqual([]);
  });

  it('enforces the 10,000 elements per page limit', () => {
    const p = valid('proposal.table');
    const text = doc.elements[TEXT_ID];
    if (!text) throw new Error('fixture changed');
    const full: typeof doc.elements = {};
    for (let i = 0; i < 10_000; i++) {
      const id = crypto.randomUUID();
      full[id] = { ...text, id, index: `b${i}` };
    }
    expect(
      validateProposalAgainstDocument(p, { ...doc, elements: full }, opts).at(-1)?.message,
    ).toMatch(/10,000/);
  });

  it('uses the page id from the fixtures', () => {
    expect(valid('proposal.mind-map').pageId).toBe(PAGE_ID);
  });
});
