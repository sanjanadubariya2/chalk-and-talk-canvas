/**
 * Plugin API, core half (A2-T3). Approved 2026-12-06 (`docs/modules/canvas-engine/plugin-api.md`).
 * Not exported until the implementation PR; Agents 4, 5 and 6 build on it only after that merges. DOM-free: the renderer and overlay half is in
 * `src/view/plugins/plugin-api.ts`.
 */
import type { ElementOperation } from '../commands/operations';
import type { Box, Vec2 } from '../math/geometry';
import type { CustomElement, ElementId, PageId } from '../model/types';
import type { Tool } from '../tools/tool';

// ---------------------------------------------------------------------------------------------
// Data validation (plugin-api.md §4.2)
// ---------------------------------------------------------------------------------------------

/** One validation problem. `path` is relative to `CustomElement.data`. */
export interface DataIssue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

export type DataParseResult<D> =
  | { readonly success: true; readonly data: D }
  | { readonly success: false; readonly error: { readonly issues: readonly DataIssue[] } };

/**
 * Validates `CustomElement.data`. Structural, so a Zod schema (`z.object(...)`) satisfies it
 * as is, and a hand-written validator can implement it without depending on Zod.
 */
export interface DataSchema<D> {
  safeParse(data: unknown): DataParseResult<D>;
}

// ---------------------------------------------------------------------------------------------
// Custom element model: the DOM-free half of `CustomElementDefinition` (plugin-api.md §4)
// ---------------------------------------------------------------------------------------------

export interface CustomElementModel<D = unknown> {
  /** `"<package>/<name>"` (schema `CUSTOM_TYPE`). The package part must equal the plugin's. */
  readonly customType: string;
  /** Current `customVersion`, an integer ≥ 1. New and migrated elements carry it. */
  readonly version: number;
  readonly dataSchema: DataSchema<D>;
  /**
   * Upgrades `data` written by an older version. Runs on load, in memory, before validation;
   * the next save persists the result. Not an undo step. Throwing keeps the element unchanged
   * and shows it as a placeholder.
   */
  migrate?(data: unknown, fromVersion: number): unknown;
  /** Unrotated local box in world units (P1). Default: the element's `x`, `y`, `width`, `height`. */
  getBounds?(el: CustomElement<D>): Box;
  /** `point` is in the element's unrotated local frame, in world units. Default: inside the box. */
  hitTest?(el: CustomElement<D>, point: Vec2, tolerance: number): boolean;
  /**
   * How selection handles resize the element: `x`, `y`, `width` and `height` change and `data`
   * does not. `'width-only'` shows only the e and w handles. Default `'free'`.
   */
  readonly resize?: 'free' | 'keep-aspect' | 'width-only' | 'none';
  /** Short plain-text description for screen readers and placeholders, such as "Number line 0 to 10". */
  describe?(el: CustomElement<D>): string;
  /**
   * Asset ids that `data` references (board-file-format.md §5, CR-AR-5). Board-file export embeds
   * them, together with every `ImageElement.assetId`. Default: none.
   */
  assetRefs?(data: D): string[];
  /**
   * `data` with its asset and element ids replaced through the old-to-new maps, on board-file
   * import (CR-AR-5). The result is validated with `dataSchema` again. Without it, the element is
   * imported unchanged and references in `data` do not resolve.
   */
  remapRefs?(data: D, map: RefMap): D;
}

/** Old-to-new id maps for `remapRefs` (board-file import). */
export interface RefMap {
  readonly assets: ReadonlyMap<string, string>;
  readonly elements: ReadonlyMap<string, string>;
}

// ---------------------------------------------------------------------------------------------
// Tools (plugin-api.md §5)
// ---------------------------------------------------------------------------------------------

/**
 * A toolbar tool. `create` returns a fresh state machine for each canvas, using the existing
 * `Tool` contract (pointer down/move/up/cancel, keys, deactivate). Tools mutate the document only
 * through `ctx.engine.commands` and show in-progress work with `ctx.setPreview`.
 */
export interface ToolDefinition {
  /** `"<package>/<name>"`, unique across plugins. */
  readonly id: string;
  /** Accessible name, also the toolbar tooltip. */
  readonly label: string;
  /** CSS cursor while the tool is active over the canvas. Default `crosshair`. */
  readonly cursor?: string;
  create(): Tool;
}

/**
 * Snapping (P5). While a pen, line or shape gesture starts, the engine asks each active provider
 * in registration order; the first non-null answer locks that provider for the rest of the
 * gesture, and every later point goes through it. Providers are cheap and synchronous.
 */
export interface SnapProvider {
  readonly id: string;
  snap(point: Vec2, info: SnapInfo): Vec2 | null;
}

export interface SnapInfo {
  readonly pageId: PageId;
  readonly zoom: number;
  readonly phase: 'start' | 'move';
  readonly pointerType: 'mouse' | 'pen' | 'touch';
}

// ---------------------------------------------------------------------------------------------
// Element operations: AI proposals and other batched edits (plugin-api.md §7, CR-A6-3)
// ---------------------------------------------------------------------------------------------

/** One operation of a batch (`commands/operations.ts`); re-exported here with the plugin API. */
export type { ElementOperation } from '../commands/operations';

export interface ApplyOperationsOptions {
  /** Undo label. Default `"Apply changes"`. */
  readonly label?: string;
  /** Select the inserted elements afterwards. Default true. */
  readonly selectInserted?: boolean;
}

export interface ApplyOperationsResult {
  /** Inserted top-level ids in operation order (groups, not their members). */
  readonly inserted: readonly ElementId[];
}

/**
 * Implemented by `EngineCore` (core, DOM-free).
 * `applyOperations` runs every operation in **one** transaction (one undo step). Inserts are
 * re-keyed above the page's current top element, keeping their relative order; inserted groups
 * keep their members contiguous. Canvas invariants, including invariant 2, are checked on the
 * result. Bounded (plugin-api.md §7): an operation on another page, a patch setting `pageId`, or a
 * result beyond `LIMITS` (elements per page, document size) fails the batch. A failing batch
 * throws `CommandError` and changes nothing.
 */
export interface EngineOperationsApi {
  applyOperations(
    pageId: PageId,
    operations: readonly ElementOperation[],
    options?: ApplyOperationsOptions,
  ): ApplyOperationsResult;
}

// ---------------------------------------------------------------------------------------------
// What the core needs from the plugin registry (implemented by `createPluginRegistry`)
// ---------------------------------------------------------------------------------------------

export interface PluginCatalog {
  elementModel(customType: string): CustomElementModel | undefined;
  snapProviders(): readonly SnapProvider[];
  /** Fires after any registration change. */
  subscribe(listener: () => void): () => void;
}
