import { IdSchema } from '@cat/contracts';
import { generateNKeysBetween } from 'fractional-indexing';
import {
  LIMITS,
  type CanvasDocument,
  type Element,
  type ElementId,
  type PageId,
} from '../model/types';
import type { Patch } from '../store/patches';
import { CommandError } from './command-error';

/**
 * Element operations (plugin-api.md §7, CR-A6-3): planning a batch of insert, update and delete
 * operations into element patches, without touching the store.
 *
 * Operations are untrusted input (plugin-api.md §1.6): they may come from an AI proposal or a
 * plugin. Planning checks the envelope by hand and never trusts the static type, so malformed
 * input of any shape fails with a `CommandError`, never with a `TypeError`. Element content is
 * validated afterwards against the `@cat/contracts` Zod schemas by the command layer
 * (`checkInvariants`), on the result of the whole batch.
 */

/**
 * One operation of a batch. Same shape as Agent 6's `ProposalOperation`. An update `patch` is a
 * shallow merge; `null` removes an optional field (or sets a nullable one to `null`); `id`, `type`
 * and `pageId` cannot change.
 */
export type ElementOperation =
  | { readonly op: 'insert'; readonly element: Element }
  | {
      readonly op: 'update';
      readonly id: ElementId;
      readonly patch: Readonly<Record<string, unknown>>;
    }
  | { readonly op: 'delete'; readonly id: ElementId };

export interface OperationPlan {
  readonly pageId: PageId;
  /** One patch per touched element, carrying its final value (`undefined`: deleted). */
  readonly patches: Patch[];
  /** Inserted elements that survive the batch, in operation order. */
  readonly inserted: readonly Element[];
  /** Existing elements that the batch changes, with their final values. */
  readonly updated: readonly Element[];
  /** Existing elements that the batch deletes, with their current values. */
  readonly deleted: readonly Element[];
  /** Number of elements on the page after the batch. */
  readonly pageElementCount: number;
}

/** Fields that `null` sets to `null` rather than removing (schema §4; ai-contract §7.4). */
const NULLABLE: Readonly<Record<string, readonly string[]>> = {
  text: ['width'],
  image: ['crop'],
  shape: ['stroke', 'fill'],
  custom: ['data'],
};

const IMMUTABLE_KEYS = new Set(['id', 'type', 'pageId']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function fail(path: string, message: string, code: CommandError['code'] = 'invalid'): never {
  throw new CommandError(code, 'operations rejected', [{ path, message }]);
}

/** Plain-data copy, so the document never aliases a caller's object. Cycles and BigInt fail. */
function cloneJson<T>(value: T, path: string): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return fail(path, 'is not JSON data');
  }
}

function validId(v: unknown): v is ElementId {
  return typeof v === 'string' && IdSchema.safeParse(v).success;
}

/**
 * Plans `operations` against `doc` for one page. Throws `CommandError` when the batch is
 * malformed, leaves `pageId` (plugin-api.md §7, bounded), or would put more than
 * `LIMITS.maxElementsPerPage` elements on the page (`'limit'`). Element validity, invariants
 * and the document size are checked by the caller on the planned result.
 *
 * Semantics (plugin-api.md §7):
 *  - operations apply in order, each seeing the previous ones;
 *  - an insert's `index` is ignored: surviving inserts are re-keyed above the page's top element in
 *    operation order, and an inserted group's inserted members follow it contiguously;
 *  - an update is a shallow merge; `null` removes an optional field or nulls a nullable one;
 *  - a delete is idempotent; deleting a group deletes its members, and a group left empty by a
 *    delete is deleted.
 */
export function planOperations(
  doc: CanvasDocument,
  pageId: PageId,
  operations: unknown,
): OperationPlan {
  if (typeof pageId !== 'string' || !doc.pages[pageId]) {
    fail('/pageId', `page "${String(pageId)}" does not exist`, 'not-found');
  }
  if (!Array.isArray(operations)) fail('/operations', 'must be an array');

  /** Working values: `undefined` means deleted in this batch. */
  const work = new Map<ElementId, Element | undefined>();
  const get = (id: ElementId): Element | undefined =>
    work.has(id) ? work.get(id) : doc.elements[id];
  /** Ids of every element on the page, before and during the batch. */
  const pageIds = new Set<ElementId>();
  for (const el of Object.values(doc.elements)) if (el.pageId === pageId) pageIds.add(el.id);
  const insertOrder: ElementId[] = [];

  const membersOf = (groupId: ElementId): ElementId[] =>
    [...pageIds].filter((id) => get(id)?.groupId === groupId);

  const remove = (id: ElementId): void => {
    const el = get(id);
    if (!el) return;
    work.set(id, undefined);
    if (el.type === 'group') for (const m of membersOf(id)) work.set(m, undefined);
    const g = el.groupId;
    if (g !== undefined && get(g) && membersOf(g).length === 0) work.set(g, undefined);
  };

  operations.forEach((raw: unknown, i) => {
    const at = `/operations/${i}`;
    if (!isRecord(raw)) fail(at, 'must be an object');
    switch (raw.op) {
      case 'insert': {
        const element = raw.element;
        if (!isRecord(element)) fail(`${at}/element`, 'must be an object');
        if (!validId(element.id)) fail(`${at}/element/id`, 'must be a UUID');
        if (element.pageId !== pageId) {
          fail(`${at}/element/pageId`, 'an operation cannot target another page');
        }
        if (get(element.id) !== undefined || insertOrder.includes(element.id)) {
          fail(`${at}/element/id`, `element "${element.id}" already exists`, 'conflict');
        }
        if (doc.elements[element.id]) {
          // Deleted earlier in this batch: re-inserting an existing id is not a new element.
          fail(`${at}/element/id`, `element "${element.id}" already exists`, 'conflict');
        }
        const copy = cloneJson(element, `${at}/element`) as unknown as Element;
        work.set(copy.id, copy);
        pageIds.add(copy.id);
        insertOrder.push(copy.id);
        break;
      }
      case 'update': {
        const id = raw.id;
        if (!validId(id)) fail(`${at}/id`, 'must be a UUID');
        const prev = get(id);
        if (!prev) fail(`${at}/id`, `element "${id}" does not exist`, 'not-found');
        if (prev.pageId !== pageId) fail(`${at}/id`, 'an operation cannot target another page');
        const patch = raw.patch;
        if (!isRecord(patch)) fail(`${at}/patch`, 'must be an object');
        const next: Record<string, unknown> = { ...prev };
        for (const key of Object.keys(patch)) {
          if (FORBIDDEN_KEYS.has(key)) fail(`${at}/patch/${key}`, 'is not an element field');
          if (IMMUTABLE_KEYS.has(key)) {
            fail(
              `${at}/patch/${key}`,
              key === 'pageId' ? 'an operation cannot target another page' : 'cannot change',
            );
          }
          const value = patch[key];
          if (value === undefined) continue;
          if (value === null && !(NULLABLE[prev.type] ?? []).includes(key)) {
            Reflect.deleteProperty(next, key);
          } else {
            next[key] = cloneJson(value, `${at}/patch/${key}`);
          }
        }
        work.set(id, next as unknown as Element);
        break;
      }
      case 'delete': {
        const id = raw.id;
        if (!validId(id)) fail(`${at}/id`, 'must be a UUID');
        const el = get(id);
        if (!el) break; // idempotent
        if (el.pageId !== pageId) fail(`${at}/id`, 'an operation cannot target another page');
        remove(id);
        break;
      }
      default:
        fail(`${at}/op`, 'must be "insert", "update" or "delete"');
    }
  });

  // Surviving inserts, re-keyed above the page's top non-inserted element.
  const inserted = new Set(insertOrder.filter((id) => get(id) !== undefined));
  let top: string | null = null;
  let count = 0;
  for (const id of pageIds) {
    const el = get(id);
    if (!el) continue;
    count++;
    if (!inserted.has(id) && (top === null || el.index > top)) top = el.index;
  }
  if (count > LIMITS.maxElementsPerPage) {
    fail(
      `/pages/${pageId}`,
      `a page holds at most ${LIMITS.maxElementsPerPage} elements; the batch would leave ${count}`,
      'limit',
    );
  }
  const clusters = new Map<ElementId, ElementId[]>();
  for (const id of inserted) {
    const el = get(id) as Element;
    const g = el.groupId;
    const key = el.type !== 'group' && g !== undefined && inserted.has(g) ? g : id;
    const list = clusters.get(key) ?? [];
    if (key === id)
      list.unshift(id); // the group itself paints first, below its members
    else list.push(id);
    clusters.set(key, list);
  }
  const paintOrder = [...clusters.values()].flat();
  const keys = paintOrder.length > 0 ? generateNKeysBetween(top, null, paintOrder.length) : [];
  paintOrder.forEach((id, i) => {
    work.set(id, { ...(get(id) as Element), index: keys[i] as string });
  });

  const patches: Patch[] = [];
  const updated: Element[] = [];
  const deleted: Element[] = [];
  for (const [id, value] of work) {
    const prev = doc.elements[id];
    if (value === prev) continue;
    patches.push({ kind: 'element', id, value });
    if (prev && value) updated.push(value);
    else if (prev) deleted.push(prev);
  }
  return {
    pageId,
    patches,
    inserted: insertOrder.filter((id) => inserted.has(id)).map((id) => get(id) as Element),
    updated,
    deleted,
    pageElementCount: count,
  };
}
