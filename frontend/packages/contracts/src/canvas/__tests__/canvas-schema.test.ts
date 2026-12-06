// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_BACKGROUND } from '../defaults';
import { canvasInvariantIssues, parseCanvasDocument } from '../invariants';
import { CanvasDocumentSchema, ElementSchema } from '../schema';
import type { CanvasDocument, CanvasElement } from '../types';
import {
  BACKEND_INITIAL_DOCUMENT,
  PAGE,
  PAGE_2,
  documentWith,
  id,
  sampleElements,
} from './fixtures';

const messages = (input: unknown) => {
  const r = parseCanvasDocument(input);
  return r.success ? [] : r.issues.map((i) => `${i.path}: ${i.message}`);
};

const firstElement = () => sampleElements()[0] as CanvasElement;

const withElement = (patch: Record<string, unknown>, pick = 0) => {
  const el = { ...sampleElements()[pick], ...patch } as CanvasElement;
  return documentWith([el]);
};

describe('valid documents', () => {
  it('accepts one element of every type, including the AR-T2 additions', () => {
    expect(messages(documentWith(sampleElements()))).toEqual([]);
  });

  it('accepts the document the backend creates for a new board (CR-A3-5 default page)', () => {
    expect(messages(BACKEND_INITIAL_DOCUMENT)).toEqual([]);
    expect(BACKEND_INITIAL_DOCUMENT.pages[PAGE].background).toEqual(DEFAULT_PAGE_BACKGROUND);
  });

  it('keeps rotation at full precision (CR-A2-2)', () => {
    const r = parseCanvasDocument(documentWith(sampleElements()));
    expect(r.success && Object.values(r.document.elements)[0]?.rotation).toBe(0.7853981633974483);
  });

  it('preserves custom element data it does not understand', () => {
    const data = { anything: [1, { nested: true }] };
    const r = ElementSchema.safeParse({ ...sampleElements()[8], data });
    expect(r.success && r.data.type === 'custom' && r.data.data).toEqual(data);
  });
});

describe('structural rules', () => {
  it.each([
    ['an unknown field', { colour: '#FFFFFF' }, 0, /Unrecognized key/],
    ['a colour that is not #RRGGBB', { color: 'white' }, 0, /#RRGGBB/],
    ['stroke points that are not triples', { points: [0, 0, 0.5, 1] }, 0, /triples/],
    ['a pressure above 1', { points: [0, 0, 1.5] }, 0, /pressure/],
    ['more than 5,000 stroke points', { points: Array(15_003).fill(0) }, 0, /too_big|Too big/i],
    ['a polygon without sides', { sides: undefined }, 1, /polygon shapes need sides/],
    ['sides on a non-polygon', { sides: 5 }, 2, /sides applies only to polygon/],
    ['sweep on a non-sector', { sweep: 1 }, 1, /sweep applies only to sector/],
    ['a sweep above 2π', { sweep: 7 }, 3, /sweep/],
    ['innerRatio on a non-ring', { innerRatio: 0.5 }, 3, /innerRatio applies only to ring/],
    ['line points that are not pairs', { points: [0, 0, 10, 10, 5] }, 5, /pairs/],
    ['an unknown measure unit', { measure: { unit: 'ft' } }, 5, /measure/],
    ['an unknown font family', { fontFamily: 'comic' }, 6, /fontFamily/],
    ['an empty handwritingStyle', { handwritingStyle: '' }, 6, /handwritingStyle/],
    ['a font size below 8', { fontSize: 4 }, 6, /fontSize/],
    ['a customType without a package', { customType: 'pdf-page' }, 8, /<package>\/<name>/],
    ['an element id that is not a UUID', { id: 'abc' }, 0, /id/],
  ])('rejects %s', (_, patch, pick, expected) => {
    const doc = withElement(patch, pick);
    const out = messages(doc).join('\n');
    expect(out).toMatch(expected);
  });

  it('rejects a schemaVersion other than 1', () => {
    expect(
      CanvasDocumentSchema.safeParse({ ...BACKEND_INITIAL_DOCUMENT, schemaVersion: 2 }).success,
    ).toBe(false);
  });
});

describe('invariants (§5)', () => {
  const twoPages = (): CanvasDocument => {
    const doc = documentWith([]);
    doc.pages[PAGE_2] = {
      id: PAGE_2,
      title: '',
      background: { color: '#FFFFFF', pattern: 'none' },
    };
    doc.pageOrder.push(PAGE_2);
    return doc;
  };

  it('1: pageOrder lists exactly the pages, without duplicates', () => {
    const doc = twoPages();
    doc.pageOrder = [PAGE, PAGE];
    expect(canvasInvariantIssues(doc).map((i) => i.message)).toEqual([
      `duplicates page ${PAGE}`,
      `must list page ${PAGE_2}`,
    ]);
  });

  it('2: elements reference an existing page, and a group on the same page', () => {
    const [stroke, poly] = sampleElements() as [CanvasElement, CanvasElement];
    const group = { ...poly, id: id(), type: 'group' as const, index: 'b0' };
    const missingPage = { ...stroke, pageId: id() };
    const notAGroup = { ...poly, groupId: missingPage.id };
    const otherPage = { ...firstElement(), groupId: group.id, pageId: PAGE_2, index: 'c0' };
    const doc = twoPages();
    for (const e of [group, missingPage, notAGroup, otherPage] as CanvasElement[])
      doc.elements[e.id] = e;
    expect(canvasInvariantIssues(doc).map((i) => i.message)).toEqual([
      `page ${missingPage.pageId} does not exist`,
      `${missingPage.id} is not a group element`,
      'the group is on another page',
    ]);
  });

  it('2: groups do not nest', () => {
    const g1 = { ...firstElement(), type: 'group', index: 'g1' } as CanvasElement;
    const g2 = {
      ...firstElement(),
      type: 'group',
      index: 'g2',
      groupId: g1.id,
    } as CanvasElement;
    expect(canvasInvariantIssues(documentWith([g1, g2])).map((i) => i.message)).toEqual([
      'groups do not nest in v1',
    ]);
  });

  it('3: every key equals the element id', () => {
    const doc = documentWith(sampleElements().slice(0, 1));
    const only = Object.values(doc.elements)[0] as CanvasElement;
    doc.elements = { [id()]: only };
    expect(canvasInvariantIssues(doc).map((i) => i.message)).toEqual([
      'must equal its key in elements',
    ]);
  });

  it('4: index values are unique within a page', () => {
    const [a, b] = sampleElements() as [CanvasElement, CanvasElement];
    expect(
      canvasInvariantIssues(documentWith([a, { ...b, index: a.index }])).map((i) => i.message),
    ).toEqual(['index a0 is already used on this page']);
  });
});
