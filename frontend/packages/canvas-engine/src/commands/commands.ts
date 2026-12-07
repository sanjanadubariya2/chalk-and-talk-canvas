import { generateNKeysBetween } from 'fractional-indexing';
import { History, type HistoryOptions } from '../history/history';
import { createPage } from '../model/factories';
import type { IdGenerator } from '../model/ids';
import {
  LIMITS,
  type CanvasDocument,
  type Element,
  type ElementId,
  type Page,
  type PageId,
} from '../model/types';
import {
  documentByteLength,
  validateElement,
  validatePage,
  type ValidationIssue,
} from '../model/validate';
import { pageElementsInOrder, reorderIndices, type ReorderOp } from '../ordering/fractional-order';
import type { DocumentStore } from '../store/document-store';
import type { CustomElementResolver } from '../plugins/custom-elements';
import { applyPatches, type ApplyResult, type ChangeSet, type Patch } from '../store/patches';
import type { PageKeys } from '../store/page-keys';
import { must } from '../util/must';
import { changesById, currentColour, recolour, type VisibilityPlan } from './visibility';
import { CommandError } from './command-error';
import { planOperations, type ElementOperation, type OperationPlan } from './operations';

export { CommandError };

/** Distributive "changes" type: any subset of one element variant's fields except id/type. */
export type ElementChanges = {
  [K in Element['type']]: Partial<Omit<Extract<Element, { type: K }>, 'id' | 'type'>>;
}[Element['type']];

/** Optional fields that can be removed with `unset`. */
export type UnsettableField = 'groupId' | 'label' | 'sides';

export interface ElementUpdate {
  id: ElementId;
  changes: ElementChanges;
  unset?: UnsettableField[];
}

export interface CommandOptions {
  /** Shown in undo/redo UI ("Undo move"). */
  label?: string;
  /**
   * Consecutive commands with the same key merge into one undo step (see History). Tools use
   * one key per gesture, e.g. `move:<gestureId>`.
   */
  coalesceKey?: string;
}

export interface LiveEdit {
  update(updates: readonly ElementUpdate[]): void;
  commit(): void;
  cancel(): void;
}

interface TxFrame {
  forward: Patch[];
  inverse: Patch[][];
  label: string | undefined;
  coalesceKey: string | undefined;
}

/**
 * `EngineCommands` (agent-2 task A2-T2). It is the only way to mutate the document. Tools,
 * plugins and AI proposals all go through it, so every change is validated, undoable and
 * visible to autosave.
 */
export class EngineCommands {
  readonly history: History;
  private tx: TxFrame | null = null;
  private live: LiveEdit | null = null;

  constructor(
    readonly store: DocumentStore,
    private readonly newId: IdGenerator,
    historyOptions: HistoryOptions = {},
    /** Validates plugin `data` on every command that changes it (plugin-api.md §4.2). */
    private readonly custom?: CustomElementResolver,
  ) {
    this.history = new History(historyOptions);
  }

  get doc(): CanvasDocument {
    return this.store.getState();
  }

  /**
   * `n` fresh `index` keys above everything on `pageId`, for new elements on top. Same result as
   * `indicesOnTop(doc.elements, pageId, n)`, without scanning the page (the store keeps the top
   * key; `DocumentStore.pageKeys`).
   */
  indicesOnTop(pageId: PageId, n: number): string[] {
    return generateNKeysBetween(this.store.pageKeys().top(pageId), null, n);
  }

  // ---------------------------------------------------------------- elements

  insertElements(elements: readonly Element[], opts: CommandOptions = {}): void {
    const doc = this.doc;
    const seen = new Set<ElementId>();
    for (const el of elements) {
      if (doc.elements[el.id] || seen.has(el.id)) {
        throw new CommandError('conflict', `element "${el.id}" already exists`);
      }
      seen.add(el.id);
    }
    this.run(
      elements.map((el) => ({ kind: 'element', id: el.id, value: el })),
      { label: 'Insert', ...opts },
    );
  }

  updateElements(updates: readonly ElementUpdate[], opts: CommandOptions = {}): void {
    this.run(this.updatePatches(updates), { label: 'Edit', ...opts });
  }

  /**
   * Start a live edit for continuous gestures (drag-move, resize, rotate, slider scrubbing).
   * Each `update` applies to the store immediately (validated, rendered), but history gets a
   * single entry on `commit()`: original values → final values. `cancel()` restores the
   * originals exactly and records nothing. Only one live edit or transaction runs at a time.
   */
  beginLiveEdit(opts: CommandOptions = {}): LiveEdit {
    if (this.tx || this.live)
      throw new CommandError('invalid', 'another transaction or live edit is in progress');
    const originals = new Map<ElementId, Element | undefined>();
    let done = false;
    const finish = () => {
      done = true;
      this.live = null;
    };
    const live: LiveEdit = {
      update: (updates) => {
        if (done) throw new CommandError('invalid', 'live edit already finished');
        const patches = this.updatePatches(updates);
        const result = applyPatches(this.doc, patches);
        const issues = this.issuesFor(result, this.doc);
        if (issues.length > 0)
          throw new CommandError('invalid', 'command would make the document invalid', issues);
        for (const p of patches) {
          if (p.kind === 'element' && !originals.has(p.id))
            originals.set(p.id, this.doc.elements[p.id]);
        }
        this.store.apply(patches);
      },
      commit: () => {
        if (done) return;
        finish();
        const forward: Patch[] = [];
        const inverse: Patch[] = [];
        for (const [id, original] of originals) {
          const current = this.doc.elements[id];
          if (current === original) continue;
          forward.push({ kind: 'element', id, value: current });
          inverse.push({ kind: 'element', id, value: original });
        }
        this.history.push({
          label: opts.label ?? 'Edit',
          forward,
          inverse,
          coalesceKey: opts.coalesceKey,
        });
        this.history.seal();
      },
      cancel: () => {
        if (done) return;
        finish();
        this.store.apply(
          [...originals].map(([id, value]) => ({ kind: 'element' as const, id, value })),
        );
      },
    };
    this.live = live;
    return live;
  }

  private updatePatches(updates: readonly ElementUpdate[]): Patch[] {
    const doc = this.doc;
    const patches: Patch[] = [];
    for (const u of updates) {
      const prev = doc.elements[u.id];
      if (!prev) throw new CommandError('not-found', `element "${u.id}" does not exist`);
      const changes = u.changes as Record<string, unknown>;
      if ('id' in changes || 'type' in changes) {
        throw new CommandError('invalid', 'updateElements cannot change id or type');
      }
      const next = { ...prev, ...changes } as Record<string, unknown>;
      for (const f of u.unset ?? []) Reflect.deleteProperty(next, f);
      patches.push({ kind: 'element', id: u.id, value: next as unknown as Element });
    }
    return patches;
  }

  /**
   * Delete elements. Deleting a group deletes its members. A group left with no members is
   * deleted too. Missing ids are ignored, so deleting is idempotent.
   */
  deleteElements(ids: readonly ElementId[], opts: CommandOptions = {}): void {
    const doc = this.doc;
    const toDelete = new Set<ElementId>();
    for (const id of ids) {
      const el = doc.elements[id];
      if (!el) continue;
      toDelete.add(id);
      if (el.type === 'group') {
        for (const m of Object.values(doc.elements)) if (m.groupId === id) toDelete.add(m.id);
      }
    }
    const affectedGroups = new Set<ElementId>();
    for (const id of toDelete) {
      const g = doc.elements[id]?.groupId;
      if (g && !toDelete.has(g)) affectedGroups.add(g);
    }
    for (const g of affectedGroups) {
      const remaining = Object.values(doc.elements).some(
        (m) => m.groupId === g && !toDelete.has(m.id),
      );
      if (!remaining) toDelete.add(g);
    }
    this.run(
      [...toDelete].map((id) => ({ kind: 'element', id, value: undefined })),
      { label: 'Delete', ...opts },
    );
  }

  /** Z-order change within one page (fractional index; nothing else is renumbered). */
  reorder(ids: readonly ElementId[], op: ReorderOp, opts: CommandOptions = {}): void {
    const first = ids.map((id) => this.doc.elements[id]).find((e) => e !== undefined);
    if (!first) return;
    const changed = reorderIndices(this.doc.elements, first.pageId, ids, op);
    this.updateElements(
      [...changed].map(([id, index]) => ({ id, changes: { index } })),
      { label: 'Reorder', ...opts },
    );
  }

  /**
   * Group elements (all on one page, none already grouped, no groups). Returns the group id.
   * The group takes the index just below its top-most member. Groups have no paint of their
   * own; the index only gives the group a unique slot.
   */
  group(ids: readonly ElementId[], opts: CommandOptions = {}): ElementId {
    const members = ids.map((id) => this.doc.elements[id]);
    if (members.length < 2 || members.some((m) => !m)) {
      throw new CommandError('invalid', 'grouping needs at least two existing elements');
    }
    const els = members as Element[];
    const pageId = must(els[0]).pageId;
    if (els.some((m) => m.pageId !== pageId || m.type === 'group' || m.groupId !== undefined)) {
      throw new CommandError(
        'invalid',
        'grouped elements must be ungrouped, non-group elements on one page',
      );
    }
    // Members become contiguous at the top-most member's paint position, keeping their relative
    // order, so no non-member paints between them (CR-A2-5 follow-up). The group element takes
    // the key just below them.
    const ordered = pageElementsInOrder(this.doc.elements, pageId);
    const memberIds = new Set(els.map((m) => m.id));
    const topIdx = Math.max(...els.map((m) => ordered.indexOf(m)));
    const below = ordered.slice(0, topIdx).findLast((e) => !memberIds.has(e.id))?.index ?? null;
    const above = ordered[topIdx + 1]?.index ?? null;
    const sortedMembers = ordered.filter((e) => memberIds.has(e.id));
    const [index, ...memberKeys] = generateNKeysBetween(below, above, sortedMembers.length + 1);
    const rekey = new Map(sortedMembers.map((m, i) => [m.id, must(memberKeys[i])]));
    const groupId = this.newId();
    this.transaction(
      () => {
        // Re-key first: the only keys between `below` and `above` are members', so moving all
        // members at once frees them for the new keys (including the group's).
        this.updateElements(
          els.map((m) => ({ id: m.id, changes: { index: must(rekey.get(m.id)) } })),
        );
        this.insertElements([
          {
            id: groupId,
            type: 'group',
            pageId,
            index: must(index),
            x: 0,
            y: 0,
            rotation: 0,
            opacity: 1,
            locked: false,
          },
        ]);
        this.updateElements(els.map((m) => ({ id: m.id, changes: { groupId } })));
      },
      { label: 'Group', ...opts },
    );
    return groupId;
  }

  ungroup(groupId: ElementId, opts: CommandOptions = {}): void {
    const g = this.doc.elements[groupId];
    if (!g || g.type !== 'group')
      throw new CommandError('not-found', `group "${groupId}" does not exist`);
    const members = Object.values(this.doc.elements).filter((m) => m.groupId === groupId);
    this.transaction(
      () => {
        this.updateElements(members.map((m) => ({ id: m.id, changes: {}, unset: ['groupId'] })));
        this.run([{ kind: 'element', id: groupId, value: undefined }], {});
      },
      { label: 'Ungroup', ...opts },
    );
  }

  /**
   * Apply a batch of element operations to one page as one undo step (plugin-api.md §7,
   * CR-A6-3). Inserts are re-keyed above the page's top element in operation order; an inserted
   * group's members follow it contiguously. The result must validate (schemas, invariants
   * including invariant 2, custom `data`) and stay within `LIMITS` (elements per page, document
   * size). Any failure throws `CommandError` and changes nothing; operations are untrusted, so
   * malformed input of any shape fails the same way. Returns the surviving inserted elements in
   * operation order. Selection is `EngineCore.applyOperations`'s job.
   */
  applyOperations(
    pageId: PageId,
    operations: readonly ElementOperation[],
    opts: CommandOptions = {},
  ): readonly Element[] {
    if (this.live) throw new CommandError('invalid', 'commit or cancel the live edit first');
    return typedRejection(() => {
      const plan = planOperations(this.doc, pageId, operations);
      this.run(plan.patches, { label: 'Apply changes', ...opts }, assertDocumentSize);
      return plan.inserted;
    });
  }

  // ---------------------------------------------------------------- pages

  addPage(
    init: { title?: string; background?: Page['background'] } = {},
    position?: number,
    opts: CommandOptions = {},
  ): PageId {
    const doc = this.doc;
    if (doc.pageOrder.length >= LIMITS.maxPages) {
      throw new CommandError('limit', `a board holds at most ${LIMITS.maxPages} pages`);
    }
    const page = createPage(this.newId(), init);
    const order = [...doc.pageOrder];
    order.splice(position ?? order.length, 0, page.id);
    this.run(
      [
        { kind: 'page', id: page.id, value: page },
        { kind: 'pageOrder', value: order },
      ],
      { label: 'Add page', ...opts },
    );
    return page.id;
  }

  updatePage(id: PageId, changes: Partial<Omit<Page, 'id'>>, opts: CommandOptions = {}): void {
    const prev = this.doc.pages[id];
    if (!prev) throw new CommandError('not-found', `page "${id}" does not exist`);
    this.run([{ kind: 'page', id, value: { ...prev, ...changes, id } }], {
      label: 'Edit page',
      ...opts,
    });
  }

  /**
   * Changes a page's background (ADR-018). Only the page changes: content is never recoloured,
   * whatever its contrast on the new surface. Improve visibility is a separate, optional step
   * (`applyVisibility`). One undo step.
   */
  setPageBackground(id: PageId, background: Page['background'], opts: CommandOptions = {}): void {
    const prev = this.doc.pages[id];
    if (!prev) throw new CommandError('not-found', `page "${id}" does not exist`);
    if (typeof background !== 'object' || background === null)
      throw new CommandError('invalid', 'background must be an object');
    this.run([{ kind: 'page', id, value: { ...prev, background: { ...background } } }], {
      label: 'Change background',
      ...opts,
    });
  }

  /**
   * Applies an Improve visibility plan (`planVisibility`) as one transaction and one undo step
   * (ADR-018). The whole plan applies or nothing does: if any planned colour is no longer the
   * one stored (the content changed since planning), it throws `CommandError('conflict')`, and
   * an invalid colour or page throws `invalid` or `not-found`. Returns the ids it recoloured.
   */
  applyVisibility(plan: VisibilityPlan, opts: CommandOptions = {}): ElementId[] {
    const doc = this.doc;
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.changes))
      throw new CommandError('invalid', 'not a visibility plan');
    if (!doc.pages[plan.pageId])
      throw new CommandError('not-found', `page "${plan.pageId}" does not exist`);
    const patches: Patch[] = [];
    const ids: ElementId[] = [];
    for (const [id, changes] of changesById(plan)) {
      const el = doc.elements[id];
      if (!el || el.pageId !== plan.pageId)
        throw new CommandError('conflict', `element "${id}" is no longer on the page`);
      for (const c of changes) {
        if (typeof c.to !== 'string' || !/^#[0-9a-fA-F]{6}$/u.test(c.to))
          throw new CommandError('invalid', `"${String(c.to)}" is not a #RRGGBB colour`);
        if (currentColour(el, c.target) !== c.from)
          throw new CommandError('conflict', `element "${id}" changed since the plan was made`);
      }
      patches.push({ kind: 'element', id, value: recolour(el, changes) });
      ids.push(id);
    }
    this.run(patches, { label: 'Improve visibility', ...opts });
    return ids;
  }

  /** Deletes a page and every element on it. The last page cannot be deleted. */
  deletePage(id: PageId, opts: CommandOptions = {}): void {
    const doc = this.doc;
    if (!doc.pages[id]) throw new CommandError('not-found', `page "${id}" does not exist`);
    if (doc.pageOrder.length <= 1)
      throw new CommandError('invalid', 'a board must keep at least one page');
    const patches: Patch[] = Object.values(doc.elements)
      .filter((e) => e.pageId === id)
      .map((e) => ({ kind: 'element', id: e.id, value: undefined }));
    patches.push({ kind: 'pageOrder', value: doc.pageOrder.filter((p) => p !== id) });
    patches.push({ kind: 'page', id, value: undefined });
    this.run(patches, { label: 'Delete page', ...opts });
  }

  /** `order` must be a permutation of the current page ids. */
  reorderPages(order: readonly PageId[], opts: CommandOptions = {}): void {
    const current = this.doc.pageOrder;
    const same =
      order.length === current.length &&
      new Set(order).size === order.length &&
      order.every((p) => p in this.doc.pages);
    if (!same)
      throw new CommandError(
        'invalid',
        'reorderPages needs a permutation of the existing page ids',
      );
    this.run([{ kind: 'pageOrder', value: [...order] }], { label: 'Reorder pages', ...opts });
  }

  /** Copy a page and its elements (new ids, group links remapped) directly after it. */
  duplicatePage(id: PageId, opts: CommandOptions = {}): PageId {
    const doc = this.doc;
    const src = doc.pages[id];
    if (!src) throw new CommandError('not-found', `page "${id}" does not exist`);
    let newPageId = '';
    this.transaction(
      () => {
        newPageId = this.addPage(
          {
            title: src.title ? `${src.title} (copy)`.slice(0, LIMITS.maxPageTitle) : '',
            background: src.background,
          },
          doc.pageOrder.indexOf(id) + 1,
        );
        const sourceEls = Object.values(doc.elements).filter((e) => e.pageId === id);
        const idMap = new Map(sourceEls.map((e) => [e.id, this.newId()]));
        this.insertElements(
          sourceEls.map((e) => {
            const copy = structuredCloneJson(e);
            copy.id = must(idMap.get(e.id));
            copy.pageId = newPageId;
            if (e.groupId) copy.groupId = must(idMap.get(e.groupId));
            return copy;
          }),
        );
      },
      { label: 'Duplicate page', ...opts },
    );
    return newPageId;
  }

  // ---------------------------------------------------------------- transactions & history

  /**
   * Run `fn` as one atomic, undoable step. Commands inside see each other's effects. If `fn`
   * throws, every change it made is rolled back and the error is rethrown. Listeners are
   * notified once, at the end.
   */
  transaction<T>(fn: () => T, opts: CommandOptions = {}): T {
    if (this.tx) return fn(); // nested: join the outer transaction
    if (this.live)
      throw new CommandError('invalid', 'cannot start a transaction during a live edit');
    const frame: TxFrame = {
      forward: [],
      inverse: [],
      label: opts.label,
      coalesceKey: opts.coalesceKey,
    };
    this.tx = frame;
    this.store.beginBatch();
    try {
      const result = fn();
      this.tx = null;
      this.history.push({
        label: frame.label ?? 'Edit',
        forward: frame.forward,
        inverse: frame.inverse.reverse().flat(),
        coalesceKey: frame.coalesceKey,
      });
      return result;
    } catch (err) {
      this.tx = null;
      for (const inv of frame.inverse.reverse()) this.store.apply(inv);
      throw err;
    } finally {
      this.store.endBatch();
    }
  }

  undo(): boolean {
    if (this.tx || this.live)
      throw new CommandError('invalid', 'cannot undo during a transaction or live edit');
    const e = this.history.takeUndo();
    if (!e) return false;
    this.store.apply(e.inverse);
    return true;
  }

  redo(): boolean {
    if (this.tx || this.live)
      throw new CommandError('invalid', 'cannot redo during a transaction or live edit');
    const e = this.history.takeRedo();
    if (!e) return false;
    this.store.apply(e.forward);
    return true;
  }

  // ---------------------------------------------------------------- internals

  private issuesFor(result: ApplyResult, base: CanvasDocument): ValidationIssue[] {
    const issues = checkInvariants(result.doc, result.changes, {
      doc: base,
      keys: this.store.pageKeys(),
    });
    if (this.custom) {
      for (const id of result.changes.elements) {
        const el = result.doc.elements[id];
        if (el?.type === 'custom') issues.push(...this.custom.changeIssues(el, base.elements[id]));
      }
    }
    return issues;
  }

  /** `check` may throw a `CommandError` for the would-be document; nothing is committed then. */
  private run(patches: Patch[], opts: CommandOptions, check?: (doc: CanvasDocument) => void): void {
    if (patches.length === 0) return;
    if (this.live) throw new CommandError('invalid', 'commit or cancel the live edit first');
    const base = this.doc;
    const result = applyPatches(base, patches);
    const issues = this.issuesFor(result, base);
    if (issues.length > 0)
      throw new CommandError('invalid', 'command would make the document invalid', issues);
    check?.(result.doc);
    const inverse = this.store.commit(result, base);
    if (this.tx) {
      this.tx.forward.push(...patches);
      this.tx.inverse.push(inverse);
    } else {
      this.history.push({
        label: opts.label ?? 'Edit',
        forward: patches,
        inverse,
        coalesceKey: opts.coalesceKey,
      });
    }
  }
}

/**
 * Dry run of `EngineCommands.applyOperations` against `doc`: the same planning, schema,
 * invariant and `LIMITS` checks, without a store or history. Plugin `data` is not validated (the
 * caller has no plugin catalog); the ghost preview draws custom elements as placeholders. Throws
 * `CommandError`.
 */
export function checkOperations(
  doc: CanvasDocument,
  pageId: PageId,
  operations: readonly ElementOperation[],
): OperationPlan {
  return typedRejection(() => {
    const plan = planOperations(doc, pageId, operations);
    const result = applyPatches(doc, plan.patches);
    const issues = checkInvariants(result.doc, result.changes);
    if (issues.length > 0) throw new CommandError('invalid', 'operations rejected', issues);
    assertDocumentSize(result.doc);
    return plan;
  });
}

/** Operations are untrusted: anything thrown while handling them becomes a `CommandError`. */
function typedRejection<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof CommandError) throw err;
    // For example a plugin validator or getter threw: still a typed rejection, never a crash.
    throw new CommandError('invalid', 'operations rejected', [
      { path: '', message: err instanceof Error ? err.message : String(err) },
    ]);
  }
}

function assertDocumentSize(doc: CanvasDocument): void {
  const bytes = documentByteLength(doc);
  if (bytes > LIMITS.maxDocumentBytes) {
    throw new CommandError('limit', 'operations rejected', [
      {
        path: '',
        message: `the document would be ${bytes} bytes; the limit is ${LIMITS.maxDocumentBytes}`,
      },
    ]);
  }
}

/**
 * What `checkInvariants` may use to avoid scanning the whole document: the document the changes
 * were applied to, and its per-page key bookkeeping (`DocumentStore.pageKeys`).
 */
export interface InvariantBase {
  readonly doc: CanvasDocument;
  readonly keys: PageKeys;
}

/**
 * Invariant checks limited to what `changes` touched (schema §5). Full-document validation
 * runs on load (`validateDocument`); this keeps per-command cost proportional to the change.
 *
 * Without `base`, the page checks (element count, duplicate `index`) scan the document once.
 * With `base` (the document `changes` were applied to, and its `PageKeys`), they cost
 * O(changed elements); only a change that adds or removes a group still scans, to check its
 * members (engine-architecture §14).
 */
export function checkInvariants(
  doc: CanvasDocument,
  changes: ChangeSet,
  base?: InvariantBase,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const affectedPages = new Set<PageId>();
  const groupsToCheck = new Set<ElementId>();

  /** Elements removed by the change: no remaining element may still name one as its group. */
  const removed = new Set<ElementId>();

  for (const id of changes.elements) {
    const el = doc.elements[id];
    if (!el) {
      removed.add(id);
      continue;
    }
    const at = `/elements/${id}`;
    if (el.id !== id)
      issues.push({ path: `${at}/id`, message: 'element id does not match its key' });
    for (const i of validateElement(el)) issues.push({ path: at + i.path, message: i.message });
    if (!doc.pages[el.pageId])
      issues.push({ path: `${at}/pageId`, message: `unknown page "${el.pageId}"` });
    affectedPages.add(el.pageId);
    if (el.groupId !== undefined) {
      const g = doc.elements[el.groupId];
      if (!g || g.type !== 'group')
        issues.push({ path: `${at}/groupId`, message: `"${el.groupId}" is not a group` });
      else if (g.pageId !== el.pageId)
        issues.push({ path: `${at}/groupId`, message: 'group is on a different page' });
      if (el.type === 'group')
        issues.push({ path: `${at}/groupId`, message: 'groups do not nest in v1' });
    }
    if (el.type === 'group') groupsToCheck.add(el.id);
  }
  for (const pid of changes.pages) {
    const page = doc.pages[pid];
    if (page)
      for (const i of validatePage(page))
        issues.push({ path: `/pages/${pid}${i.path}`, message: i.message });
  }
  if (changes.pageOrder || changes.pages.size > 0) {
    const order = doc.pageOrder;
    const keys = Object.keys(doc.pages);
    if (order.length === 0)
      issues.push({ path: '/pageOrder', message: 'a board must keep at least one page' });
    if (
      new Set(order).size !== order.length ||
      order.length !== keys.length ||
      !order.every((p) => p in doc.pages)
    ) {
      issues.push({ path: '/pageOrder', message: 'pageOrder must list exactly the page ids' });
    }
    if (keys.length > LIMITS.maxPages)
      issues.push({ path: '/pages', message: `at most ${LIMITS.maxPages} pages` });
  }
  if (affectedPages.size === 0 && groupsToCheck.size === 0 && removed.size === 0) return issues;

  // The fast path needs bookkeeping of the base document, and no group added or removed: a
  // removed group's members and a changed group's members are found by a scan.
  const fast =
    base !== undefined &&
    base.keys.source === base.doc.elements &&
    groupsToCheck.size === 0 &&
    ![...removed].some((id) => base.doc.elements[id]?.type === 'group');
  if (fast) issues.push(...pageIssuesFromKeys(doc, changes, base));
  else issues.push(...pageIssuesByScan(doc, changes, affectedPages, groupsToCheck, removed));
  return issues;
}

/** Element count and duplicate `index` on the affected pages, from the base's `PageKeys`. */
function pageIssuesFromKeys(
  doc: CanvasDocument,
  changes: ChangeSet,
  base: InvariantBase,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const counts = new Map<PageId, number>();
  const pageCount = (pid: PageId) => counts.get(pid) ?? base.keys.count(pid);
  /** Changed elements by the page and key they hold after the change. */
  const claimed = new Map<string, ElementId>();
  for (const id of changes.elements) {
    const before = base.doc.elements[id];
    const el = doc.elements[id];
    if (before) counts.set(before.pageId, pageCount(before.pageId) - 1);
    if (!el) continue;
    counts.set(el.pageId, pageCount(el.pageId) + 1);
    // Another holder of the key: an unchanged element that holds it in the base, or a changed
    // element that took it earlier in this change set.
    const key = `${el.pageId}\u0000${el.index}`;
    const owner =
      base.keys.owners(el.pageId, el.index).find((o) => !changes.elements.has(o)) ??
      claimed.get(key);
    if (owner !== undefined) {
      issues.push({
        path: `/elements/${el.id}/index`,
        message: `index "${el.index}" is already used by "${owner}"`,
      });
    }
    if (!claimed.has(key)) claimed.set(key, el.id);
  }
  const pages = new Set<PageId>();
  for (const id of changes.elements) {
    const pid = doc.elements[id]?.pageId;
    if (pid !== undefined) pages.add(pid);
  }
  for (const pid of pages) {
    if (pageCount(pid) > LIMITS.maxElementsPerPage) {
      issues.push({
        path: `/pages/${pid}`,
        message: `a page holds at most ${LIMITS.maxElementsPerPage} elements`,
      });
    }
  }
  return issues;
}

/** The page and group checks by one scan of every element. */
function pageIssuesByScan(
  doc: CanvasDocument,
  changes: ChangeSet,
  affectedPages: ReadonlySet<PageId>,
  groupsToCheck: ReadonlySet<ElementId>,
  removed: ReadonlySet<ElementId>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  // A duplicate index is reported only when it involves a changed element, so only indices
  // held by changed elements need tracking. Looking them up per page avoids building a key for
  // every element of the page.
  const changedIndices = new Map<PageId, Set<string>>();
  for (const id of changes.elements) {
    const el = doc.elements[id];
    if (!el) continue;
    let set = changedIndices.get(el.pageId);
    if (!set) changedIndices.set(el.pageId, (set = new Set()));
    set.add(el.index);
  }
  const indexOwners = new Map<string, ElementId>();
  const counts = new Map<PageId, number>();
  for (const el of Object.values(doc.elements)) {
    // Invariant 2 after a delete: a member must not outlive its group.
    if (el.groupId !== undefined && removed.has(el.groupId)) {
      issues.push({
        path: `/elements/${el.id}/groupId`,
        message: `"${el.groupId}" is not a group`,
      });
    }
    if (
      groupsToCheck.has(el.groupId ?? '') &&
      must(doc.elements[must(el.groupId)]).pageId !== el.pageId
    ) {
      issues.push({
        path: `/elements/${el.id}/groupId`,
        message: 'group is on a different page',
      });
    }
    if (!affectedPages.has(el.pageId)) continue;
    counts.set(el.pageId, (counts.get(el.pageId) ?? 0) + 1);
    if (!changedIndices.get(el.pageId)?.has(el.index)) continue;
    const key = `${el.pageId}\u0000${el.index}`;
    const owner = indexOwners.get(key);
    if (owner !== undefined && (changes.elements.has(el.id) || changes.elements.has(owner))) {
      issues.push({
        path: `/elements/${el.id}/index`,
        message: `index "${el.index}" is already used by "${owner}"`,
      });
    }
    indexOwners.set(key, el.id);
  }
  for (const [pid, n] of counts) {
    if (n > LIMITS.maxElementsPerPage) {
      issues.push({
        path: `/pages/${pid}`,
        message: `a page holds at most ${LIMITS.maxElementsPerPage} elements`,
      });
    }
  }
  return issues;
}

function structuredCloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
