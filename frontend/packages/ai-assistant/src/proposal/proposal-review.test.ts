import { describe, expect, it } from 'vitest';
import { BOARD_ID, STROKE_ID, baseDocument, fixtureJson } from '../test-support/fixtures';
import { parseProposal } from '../validation/proposal-validation';
import { buildApplyPlan, reviewProposal } from './proposal-review';

const proposal = (name: string) => {
  const r = parseProposal(fixtureJson(name));
  if (!r.ok) throw new Error('invalid fixture');
  return r.value;
};

describe('reviewProposal', () => {
  it('describes every operation in plain text', () => {
    const review = reviewProposal(
      proposal('proposal.worked-example'),
      { document: baseDocument(), revision: 37 },
      BOARD_ID,
    );
    expect(review.valid).toBe(true);
    expect(review.boardChanged).toBe(false);
    expect(review.operations.map((o) => o.description)).toEqual([
      'Add text "Worked example: 3/4 + 1/8"',
      'Add text "Step 1. Find a common denominator: 8."',
      'Add text "Step 2. Rewrite 3/4 as 6/8."',
      'Add text "Step 3. Add the numerators: 6/8 + 1/8 = 7/8."',
      'Add rectangle',
      'Add arrow',
    ]);
  });

  it('describes mind-map, update and delete operations', () => {
    const doc = baseDocument();
    expect(
      reviewProposal(proposal('proposal.mind-map'), { document: doc, revision: 37 }, BOARD_ID)
        .operations[0]?.description,
    ).toBe('Add ellipse "Fractions"');
    const ops = reviewProposal(
      proposal('proposal.update-delete'),
      { document: doc, revision: 37 },
      BOARD_ID,
    ).operations;
    expect(ops.map((o) => o.description)).toEqual([
      'Change text "3/4 + 1/8": color, fontSize',
      'Remove ink stroke',
    ]);
  });

  it('warns when the board changed since the proposal was made', () => {
    const review = reviewProposal(
      proposal('proposal.table'),
      { document: baseDocument(), revision: 40 },
      BOARD_ID,
    );
    expect(review.boardChanged).toBe(true);
    expect(review.valid).toBe(true);
  });
});

describe('buildApplyPlan', () => {
  it('builds a plan with all operations by default, in proposal order', () => {
    const p = proposal('proposal.table');
    const r = buildApplyPlan(p, { document: baseDocument(), revision: 37 }, BOARD_ID);
    expect(r.ok && r.value.operations).toEqual(p.operations);
  });

  it('supports partial accept, de-duplicated and ordered', () => {
    const p = proposal('proposal.table');
    const r = buildApplyPlan(p, { document: baseDocument(), revision: 37 }, BOARD_ID, [3, 1, 3]);
    expect(r.ok && r.value.operations).toEqual([p.operations[1], p.operations[3]]);
  });

  it('refuses an empty selection or a plan that no longer fits the document', () => {
    const p = proposal('proposal.update-delete');
    expect(buildApplyPlan(p, { document: baseDocument(), revision: 37 }, BOARD_ID, []).ok).toBe(
      false,
    );
    const base = baseDocument();
    const doc = {
      ...base,
      elements: Object.fromEntries(Object.entries(base.elements).filter(([k]) => k !== STROKE_ID)),
    };
    expect(buildApplyPlan(p, { document: doc, revision: 38 }, BOARD_ID).ok).toBe(false);
  });
});
