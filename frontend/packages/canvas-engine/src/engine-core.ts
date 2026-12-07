import { EngineCommands } from './commands/commands';
import type { HistoryOptions } from './history/history';
import { pickTopmost, marqueeHitsElement, type MarqueeMode } from './geometry/hit-test';
import type { GeometryContext, TextMeasurer } from './geometry/element-geometry';
import type { Box, Vec2 } from './math/geometry';
import type { IdGenerator } from './model/ids';
import type { CanvasDocument, CustomElement, Element, ElementId, PageId } from './model/types';
import { formatIssues, validateDocument } from './model/validate';
import { CustomElementResolver, type CustomStatus } from './plugins/custom-elements';
import type { ElementOperation } from './commands/operations';
import type {
  ApplyOperationsOptions,
  ApplyOperationsResult,
  EngineOperationsApi,
  PluginCatalog,
} from './plugins/plugin-api';
import { SelectionState, selectableIdFor } from './selection/selection';
import { SpatialIndex } from './spatial/spatial-index';
import { DocumentStore } from './store/document-store';
import { planVisibility, type VisibilityMapping, type VisibilityPlan } from './commands/visibility';

/**
 * Renderer-independent engine core: store + commands + history + spatial index + selection.
 * The renderer (ADR-004, pending) and the React binding sit on top of this and only read
 * from it, or call `commands`.
 */
export interface EngineEnvironment {
  measureText: TextMeasurer;
  /** The app's plugin registry (`createPluginRegistry`, plugin-api.md §3). */
  plugins?: PluginCatalog;
}

export class EngineCore implements EngineOperationsApi {
  readonly store: DocumentStore;
  readonly geometry: GeometryContext;
  readonly plugins: PluginCatalog | undefined;
  private readonly custom: CustomElementResolver;
  private readonly pluginListeners = new Set<() => void>();
  readonly commands: EngineCommands;
  readonly index: SpatialIndex;
  readonly selection = new SelectionState();
  private readonly unsubscribe: () => void;

  constructor(
    doc: CanvasDocument,
    env: EngineEnvironment,
    readonly newId: IdGenerator,
    options: { history?: HistoryOptions } = {},
  ) {
    const result = validateDocument(doc);
    if (!result.ok) throw new Error(`Invalid canvas document:\n${formatIssues(result.issues)}`);
    this.plugins = env.plugins;
    this.custom = new CustomElementResolver(env.plugins);
    this.geometry = {
      measureText: env.measureText,
      customElement: (el) => this.custom.ready(el),
    };
    this.store = new DocumentStore(doc);
    this.commands = new EngineCommands(this.store, newId, options.history, this.custom);
    this.index = new SpatialIndex(this.geometry);
    this.persistMigrations();
    this.index.rebuild(this.doc.elements);
    const offPlugins = env.plugins?.subscribe(() => this.pluginsChanged()) ?? (() => undefined);
    const offStore = this.store.subscribe((d, changes) => {
      this.index.apply(changes.elements, d.elements);
      // Keep selection pointing at live elements (undo can remove them).
      const sel = this.selection.get();
      if ([...sel].some((id) => changes.elements.has(id) && !d.elements[id])) {
        this.selection.set([...sel].filter((id) => d.elements[id]));
      }
    });
    this.unsubscribe = () => {
      offPlugins();
      offStore();
    };
  }

  /** How a custom element is shown: by its plugin, or as a placeholder (plugin-api.md §4). */
  customStatus(el: CustomElement): CustomStatus {
    return this.custom.status(el);
  }

  /** Fires after plugin registrations change, once elements are migrated and re-indexed. */
  onPluginsChange(listener: () => void): () => void {
    this.pluginListeners.add(listener);
    return () => this.pluginListeners.delete(listener);
  }

  private pluginsChanged(): void {
    this.custom.reset();
    this.persistMigrations();
    this.index.rebuild(this.doc.elements);
    for (const l of [...this.pluginListeners]) l();
  }

  /** Writes migrated custom data outside undo history; autosave persists it (§4.3). */
  private persistMigrations(): void {
    const patches = this.custom.migrationPatches(this.doc);
    if (patches.length > 0) this.store.apply(patches);
  }

  get doc(): CanvasDocument {
    return this.store.getState();
  }

  /**
   * Improve visibility, step 1 (A2-T5, ADR-018): colour changes for content on `pageId` below 3:1
   * on `targetSurface`, using the app's `mapping` (`@cat/ui` `mapInkToSurface`). Pure: nothing
   * changes until `commands.applyVisibility(plan)`; show it first with
   * `CanvasController.previewVisibility(plan)`.
   */
  planVisibility(
    pageId: PageId,
    targetSurface: string,
    mapping: VisibilityMapping,
  ): VisibilityPlan {
    return planVisibility(this.doc, pageId, targetSurface, mapping);
  }

  /**
   * Applies a batch of element operations to `pageId` as one undo step (plugin-api.md §7,
   * CR-A6-3), then selects the inserted elements (their groups, for grouped members) unless
   * `selectInserted` is false. Bounded to the page and to `LIMITS`; a failing batch throws
   * `CommandError` and changes nothing. See `EngineCommands.applyOperations`.
   */
  applyOperations(
    pageId: PageId,
    operations: readonly ElementOperation[],
    options: ApplyOperationsOptions = {},
  ): ApplyOperationsResult {
    const inserted = this.commands.applyOperations(
      pageId,
      operations,
      options.label === undefined ? {} : { label: options.label },
    );
    if (options.selectInserted !== false && inserted.length > 0) {
      this.selection.set(new Set(inserted.map(selectableIdFor)));
    }
    return { inserted: inserted.filter((el) => el.groupId === undefined).map((el) => el.id) };
  }

  /** Top-most unlocked element at world point `p` on `pageId`. */
  elementAt(
    pageId: PageId,
    p: Vec2,
    tolerance: number,
    filter?: (el: Element) => boolean,
  ): Element | null {
    const doc = this.doc;
    // Broad phase radius: tolerance only. Indexed bounds already include ink width.
    const candidates = this.index
      .searchPoint(pageId, p, tolerance)
      .map((id) => doc.elements[id])
      .filter((e): e is Element => e !== undefined);
    return pickTopmost(candidates, p, tolerance, this.geometry, filter ? { filter } : {});
  }

  /** Unlocked elements selected by a marquee on `pageId`. */
  elementsInBox(pageId: PageId, box: Box, mode: MarqueeMode = 'contain'): Element[] {
    const doc = this.doc;
    return this.index
      .searchBox(pageId, box)
      .map((id) => doc.elements[id])
      .filter((e): e is Element => e !== undefined && !e.locked)
      .filter((e) => marqueeHitsElement(e, box, mode, this.geometry));
  }

  /** Ids on `pageId` whose bounds intersect `box`, for viewport culling. */
  visibleIds(pageId: PageId, box: Box): ElementId[] {
    return this.index.searchBox(pageId, box);
  }

  dispose(): void {
    this.unsubscribe();
  }
}
