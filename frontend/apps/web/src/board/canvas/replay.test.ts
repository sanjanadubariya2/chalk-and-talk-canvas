import { createDocument, type CanvasDocument, type Element } from '@cat/canvas-engine';
import { describe, expect, it } from 'vitest';
import { replayOrder, startReplay, uuidV7Time, type ReplayView } from './replay';

const BOARD = '0193a1b2-0000-7000-8000-0000000000b1';
const PAGE = '0193a1b2-0000-7000-8000-0000000000a1';
const OTHER_PAGE = '0193a1b2-0000-7000-8000-0000000000a2';

/** A UUID v7 made at `ms`, with `n` to tell apart ids made in the same millisecond. */
function v7(ms: number, n: number): string {
  const time = ms.toString(16).padStart(12, '0');
  return `${time.slice(0, 8)}-${time.slice(8)}-7000-8000-${n.toString(16).padStart(12, '0')}`;
}

function stroke(id: string, index: string, pageId = PAGE): Element {
  return {
    id,
    type: 'stroke',
    pageId,
    index,
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    tool: 'pen',
    points: [0, 0, 0.5, 10, 0, 0.5],
    color: '#000000',
    size: 4,
    smoothing: 0.5,
    isComplete: true,
  };
}

function doc(...elements: Element[]): CanvasDocument {
  const d = createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-07T09:00:00Z' });
  return { ...d, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

/** A canvas that records the display filters it was given. */
function fakeView() {
  const filters: (string[] | null)[] = [];
  const view: ReplayView = {
    setDisplayFilter: (ids) => filters.push(ids === null ? null : [...ids]),
  };
  return { view, filters };
}

describe('uuidV7Time', () => {
  it('reads the creation time of a UUID v7 and nothing else', () => {
    expect(uuidV7Time(v7(1_765_000_000_000, 1))).toBe(1_765_000_000_000);
    expect(uuidV7Time('0193a1b2-0000-4000-8000-000000000001')).toBeNull();
    expect(uuidV7Time('not-an-id')).toBeNull();
  });
});

describe('replayOrder', () => {
  it('orders the page by creation time, not paint order', () => {
    const first = stroke(v7(1000, 1), 'a2');
    const second = stroke(v7(2000, 2), 'a0');
    const third = stroke(v7(3000, 3), 'a1');
    expect(replayOrder(doc(third, first, second), PAGE)).toEqual([first.id, second.id, third.id]);
  });

  it('keeps paint order within a millisecond and puts ids that are not v7 last', () => {
    const legacy = stroke('0193a1b2-0000-4000-8000-000000000009', 'a0');
    const a = stroke(v7(1000, 2), 'a2');
    const b = stroke(v7(1000, 1), 'a1');
    expect(replayOrder(doc(legacy, a, b), PAGE)).toEqual([b.id, a.id, legacy.id]);
  });

  it('leaves out other pages and groups, which draw nothing themselves', () => {
    const own = stroke(v7(1000, 1), 'a0');
    const elsewhere = stroke(v7(500, 2), 'a1', OTHER_PAGE);
    const group = {
      ...stroke(v7(1500, 3), 'a2'),
      type: 'group',
    } as unknown as Element;
    expect(replayOrder(doc(own, elsewhere, group), PAGE)).toEqual([own.id]);
  });
});

describe('startReplay', () => {
  it('starts with nothing shown, then shows the first items, clamped', () => {
    const { view, filters } = fakeView();
    const session = startReplay(view, ['a', 'b', 'c']);
    expect(session.total).toBe(3);
    session.show(2);
    session.show(9);
    session.show(-1);
    expect(filters).toEqual([[], ['a', 'b'], ['a', 'b', 'c'], []]);
  });

  it('draws everything again when it ends, once', () => {
    const { view, filters } = fakeView();
    const session = startReplay(view, ['a']);
    session.end();
    session.end();
    session.show(1);
    expect(filters).toEqual([[], null]);
  });
});
