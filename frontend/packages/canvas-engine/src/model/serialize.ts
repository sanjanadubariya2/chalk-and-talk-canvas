import { round2 } from '../math/geometry';
import type { CanvasDocument, Element, Page } from './types';

/**
 * Serialisation for persistence (schema §2: numbers rounded to 2 decimal places, except
 * `rotation`, which is stored at full precision; CR-A2-2).
 *
 * `custom.data` is plugin-owned and opaque (schema §4.7, §5), so it is copied verbatim and
 * never rounded. Everything else, including unknown custom types, round-trips unchanged
 * apart from rounding.
 */
export function serializeDocument(doc: CanvasDocument): CanvasDocument {
  const pages: Record<string, Page> = {};
  for (const [k, p] of Object.entries(doc.pages)) pages[k] = roundDeep(p);
  const elements: Record<string, Element> = {};
  for (const [k, el] of Object.entries(doc.elements)) elements[k] = serializeElement(el);
  return {
    schemaVersion: doc.schemaVersion,
    boardId: doc.boardId,
    pages,
    pageOrder: [...doc.pageOrder],
    elements,
    meta: { ...doc.meta },
  };
}

export function serializeElement(el: Element): Element {
  if (el.type === 'custom') {
    const { data, ...rest } = el;
    return {
      ...roundDeep(rest),
      rotation: el.rotation,
      data: structuredCloneJson(data),
    } as Element;
  }
  return { ...roundDeep(el), rotation: el.rotation };
}

export function toJson(doc: CanvasDocument): string {
  return JSON.stringify(serializeDocument(doc));
}

function roundDeep<T>(value: T): T {
  if (typeof value === 'number') return round2(value) as T;
  if (Array.isArray(value)) return value.map((v) => roundDeep(v)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = roundDeep(v);
    }
    return out as T;
  }
  return value;
}

function structuredCloneJson<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}
