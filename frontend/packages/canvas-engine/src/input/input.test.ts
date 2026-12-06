// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { pe } from '../test-support/fixtures';
import type { Viewport } from '../viewport/viewport';
import { InputRouter, type RouterAction } from './input-router';
import { normalizePointer, normalizePressure, type RawPointerInput } from './pointer';

const types = (a: RouterAction[]) => a.map((x) => x.type);

function router(policy?: 'auto' | 'draw' | 'navigate') {
  let vp: Viewport = { x: 0, y: 0, zoom: 1 };
  const r = new InputRouter(() => vp, policy ? { touchPolicy: policy } : {});
  const run = (a: RouterAction[]) => {
    for (const x of a) if (x.type === 'viewport') vp = x.viewport;
    return a;
  };
  return { r, run, vp: () => vp };
}

describe('pointer normalisation', () => {
  const raw: RawPointerInput = {
    pointerId: 3,
    pointerType: 'pen',
    clientX: 110,
    clientY: 220,
    pressure: 0.8,
    button: 0,
    buttons: 1,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: true,
    timeStamp: 5,
    coalesced: [
      { clientX: 105, clientY: 215, pressure: 0.7, timeStamp: 3 },
      { clientX: 110, clientY: 220, pressure: 0.8, timeStamp: 5 },
    ],
  };

  it('converts client → canvas → world and keeps coalesced samples (without duplicating the last)', () => {
    const e = normalizePointer(raw, { x: 1000, y: 0, zoom: 2 }, { x: 10, y: 20 });
    expect(e.screen).toEqual({ x: 100, y: 200 });
    expect(e.world).toEqual({ x: 1050, y: 100 });
    expect(e.samples.map((s) => s.screen)).toEqual([
      { x: 95, y: 195 },
      { x: 100, y: 200 },
    ]);
    expect(e.modKey).toBe(true);
    expect(e.pressure).toBe(0.8);
  });

  it('uses hardware pressure for pens only', () => {
    expect(normalizePressure('pen', 0, true)).toBe(0.05);
    expect(normalizePressure('pen', 2, true)).toBe(1);
    expect(normalizePressure('mouse', 0.5, true)).toBe(0.5);
    expect(normalizePressure('touch', 1, true)).toBe(0.5);
  });
});

describe('InputRouter', () => {
  it('routes mouse left to the tool; middle button and space+left pan', () => {
    const { r, run, vp } = router();
    expect(types(r.pointerDown(pe(0, 0)))).toEqual(['tool-down']);
    expect(types(r.pointerMove(pe(5, 5)))).toEqual(['tool-move']);
    expect(types(r.pointerUp(pe(5, 5)))).toEqual(['tool-up']);

    expect(r.pointerDown(pe(0, 0, { button: 1 }))).toEqual([]);
    run(r.pointerMove(pe(30, 0)));
    r.pointerUp(pe(30, 0));
    expect(vp().x).toBe(-30);

    r.setSpaceHeld(true);
    expect(r.pointerDown(pe(0, 0))).toEqual([]);
    expect(types(r.pointerMove(pe(0, 10)))).toEqual(['viewport']);
    r.pointerUp(pe(0, 10));
    r.setSpaceHeld(false);
    expect(r.pointerDown(pe(0, 0, { button: 2 }))).toEqual([]); // right click ignored
  });

  it('palm rejection: after a pen is seen, touch navigates; touch is ignored while the pen is down', () => {
    const { r } = router('auto');
    expect(r.touchDraws()).toBe(true);
    r.pointerDown(pe(0, 0, { type: 'pen', id: 9 }));
    expect(r.pointerDown(pe(50, 50, { type: 'touch', id: 1 }))).toEqual([]); // palm
    expect(types(r.pointerMove(pe(1, 1, { type: 'pen', id: 9 })))).toEqual(['tool-move']);
    r.pointerUp(pe(1, 1, { type: 'pen', id: 9 }));
    r.pointerUp(pe(50, 50, { type: 'touch', id: 1 }));
    expect(r.touchDraws()).toBe(false);
    expect(r.pointerDown(pe(0, 0, { type: 'touch', id: 2 }))).toEqual([]); // pans instead
    expect(types(r.pointerMove(pe(0, 20, { type: 'touch', id: 2 })))).toEqual(['viewport']);
  });

  it('a pen interrupts an in-progress touch stroke', () => {
    const { r } = router('auto');
    r.pointerDown(pe(0, 0, { type: 'touch', id: 1 }));
    expect(types(r.pointerDown(pe(5, 5, { type: 'pen', id: 9 })))).toEqual([
      'tool-cancel',
      'tool-down',
    ]);
  });

  it('second finger cancels the stroke and pinches; leftover finger never draws', () => {
    const { r, run, vp } = router('draw');
    expect(types(r.pointerDown(pe(100, 100, { type: 'touch', id: 1 })))).toEqual(['tool-down']);
    expect(types(r.pointerDown(pe(200, 100, { type: 'touch', id: 2 })))).toEqual(['tool-cancel']);
    run(r.pointerMove(pe(250, 100, { type: 'touch', id: 2 })));
    run(r.pointerMove(pe(50, 100, { type: 'touch', id: 1 })));
    expect(vp().zoom).toBeCloseTo(2);
    r.pointerUp(pe(250, 100, { type: 'touch', id: 2 }));
    expect(r.pointerMove(pe(60, 100, { type: 'touch', id: 1 }))).toEqual([]);
    r.pointerUp(pe(60, 100, { type: 'touch', id: 1 }));
    expect(types(r.pointerDown(pe(0, 0, { type: 'touch', id: 3 })))).toEqual(['tool-down']); // back to idle
  });

  it('pointercancel cancels the tool instead of committing', () => {
    const { r } = router();
    r.pointerDown(pe(0, 0));
    expect(types(r.pointerCancel(pe(0, 0)))).toEqual(['tool-cancel']);
  });

  it('touchPolicy navigate never draws with touch', () => {
    const { r } = router('navigate');
    expect(r.pointerDown(pe(0, 0, { type: 'touch', id: 1 }))).toEqual([]);
  });
});
