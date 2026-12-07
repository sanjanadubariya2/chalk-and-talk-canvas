// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { GeometryContext } from '../geometry/element-geometry';
import type { CustomElement } from '../model/types';
import type { CustomElementModel } from '../plugins/plugin-api';
import { PAGE_ID, rect, testGeometry, uid } from '../test-support/fixtures';
import { hitTestHandles, resizeHandlesFor, resizeModeOf, selectionFrame } from './transform';

function custom(name: string, customType: string): CustomElement {
  return {
    id: uid(name),
    type: 'custom',
    pageId: PAGE_ID,
    index: 'a0',
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType,
    customVersion: 1,
    data: {},
  };
}

const model = (resize: CustomElementModel['resize']): CustomElementModel => ({
  customType: 'sample/x',
  version: 1,
  dataSchema: { safeParse: (d) => ({ success: true, data: d }) },
  ...(resize ? { resize } : {}),
});

const geometry: GeometryContext = {
  ...testGeometry,
  customElement: (el) => {
    const modes: Record<string, CustomElementModel['resize']> = {
      'sample/keep': 'keep-aspect',
      'sample/width': 'width-only',
      'sample/none': 'none',
      'sample/free': undefined,
    };
    return el.customType in modes ? { model: model(modes[el.customType]), element: el } : null;
  },
};

describe('custom element resize modes (plugin-api.md §4)', () => {
  it('uses a single element’s mode', () => {
    expect(resizeModeOf([custom('k', 'sample/keep')], geometry)).toBe('keep-aspect');
    expect(resizeModeOf([custom('w', 'sample/width')], geometry)).toBe('width-only');
    expect(resizeModeOf([custom('n', 'sample/none')], geometry)).toBe('none');
    expect(resizeModeOf([custom('f', 'sample/free')], geometry)).toBe('free');
    expect(resizeModeOf([custom('u', 'sample/unknown')], geometry)).toBe('free'); // placeholder
  });

  it('combines a multi-selection conservatively', () => {
    const r = rect(uid('r'));
    expect(resizeModeOf([r, custom('k', 'sample/keep')], geometry)).toBe('keep-aspect');
    expect(resizeModeOf([r, custom('w', 'sample/width')], geometry)).toBe('none');
    expect(resizeModeOf([r, custom('n', 'sample/none')], geometry)).toBe('none');
    expect(resizeModeOf([r, rect(uid('s'))], geometry)).toBe('free');
  });

  it('limits the handles that are drawn and hit', () => {
    const width = selectionFrame([custom('w', 'sample/width')], geometry);
    expect(width?.resize).toBe('width-only');
    expect(resizeHandlesFor(must(width))).toEqual(['e', 'w']);
    expect(hitTestHandles(must(width), { x: 100, y: 50 }, 22, 44)).toBeNull(); // se corner
    expect(hitTestHandles(must(width), { x: 100, y: 25 }, 22, 44)).toBe('e');

    const none = must(selectionFrame([custom('n', 'sample/none')], geometry));
    expect(resizeHandlesFor(none)).toEqual([]);
    expect(hitTestHandles(none, { x: 100, y: 25 }, 22, 44)).toBeNull();
    expect(hitTestHandles(none, { x: 50, y: -44 }, 22, 44)).toBe('rotate');

    const free = must(selectionFrame([rect(uid('r'))], geometry));
    expect(free.resize).toBeUndefined();
    expect(resizeHandlesFor(free)).toHaveLength(8);
  });
});

function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error('missing');
  return v;
}
