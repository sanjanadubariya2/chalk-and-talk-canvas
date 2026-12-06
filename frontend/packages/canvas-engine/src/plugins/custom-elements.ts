import type { CustomElement, CanvasDocument, Element } from '../model/types';
import type { ValidationIssue } from '../model/validate';
import type { Patch } from '../store/patches';
import type { CustomElementModel, DataIssue, PluginCatalog } from './plugin-api';

/**
 * What the engine can do with a custom element (plugin-api.md §4):
 *  - `ready`: registered, migrated in memory if older, and valid. `element` carries the current
 *    `customVersion` and the parsed `data`, and is what plugins receive.
 *  - `unknown`: no plugin registered for the type. Preserved, drawn as a placeholder.
 *  - `newer`: written by a newer plugin version (D10). Treated as unknown; `data` is read-only.
 *  - `invalid`: `data` fails the plugin's schema or migration (D5). Preserved, placeholder.
 */
export type CustomStatus =
  | {
      readonly kind: 'ready';
      readonly model: CustomElementModel;
      readonly element: CustomElement;
      /** Set when the stored element is older and `migrate` upgraded it in memory. */
      readonly migratedData?: unknown;
    }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'newer'; readonly model: CustomElementModel }
  | {
      readonly kind: 'invalid';
      readonly model: CustomElementModel;
      readonly issues: readonly DataIssue[];
    };

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function parse(
  model: CustomElementModel,
  data: unknown,
): ReturnType<CustomElementModel['dataSchema']['safeParse']> {
  try {
    return model.dataSchema.safeParse(data);
  } catch (err) {
    return {
      success: false,
      error: { issues: [{ path: [], message: `validator threw: ${message(err)}` }] },
    };
  }
}

export function resolveCustom(
  el: CustomElement,
  model: CustomElementModel | undefined,
): CustomStatus {
  if (!model) return { kind: 'unknown' };
  if (el.customVersion > model.version) return { kind: 'newer', model };
  let data: unknown = el.data;
  const older = el.customVersion < model.version;
  if (older) {
    if (!model.migrate) {
      return {
        kind: 'invalid',
        model,
        issues: [{ path: [], message: `no migration from version ${el.customVersion}` }],
      };
    }
    try {
      data = model.migrate(el.data, el.customVersion);
    } catch (err) {
      return {
        kind: 'invalid',
        model,
        issues: [
          {
            path: [],
            message: `migration from version ${el.customVersion} failed: ${message(err)}`,
          },
        ],
      };
    }
  }
  const parsed = parse(model, data);
  if (!parsed.success) return { kind: 'invalid', model, issues: parsed.error.issues };
  const element: CustomElement = { ...el, customVersion: model.version, data: parsed.data };
  return older
    ? { kind: 'ready', model, element, migratedData: data }
    : { kind: 'ready', model, element };
}

/**
 * Resolves custom elements against the plugin catalog. Results are cached per element object
 * (elements are immutable; a change creates a new object) and dropped when registrations change.
 */
export class CustomElementResolver {
  private cache = new WeakMap<CustomElement, CustomStatus>();

  constructor(private readonly catalog: PluginCatalog | undefined) {}

  /** Registrations changed: forget every cached result. */
  reset(): void {
    this.cache = new WeakMap();
  }

  status(el: CustomElement): CustomStatus {
    let s = this.cache.get(el);
    if (!s) {
      s = resolveCustom(el, this.catalog?.elementModel(el.customType));
      this.cache.set(el, s);
    }
    return s;
  }

  /** The model and the element as plugins see it, or null when a placeholder is shown. */
  ready(el: CustomElement): { model: CustomElementModel; element: CustomElement } | null {
    const s = this.status(el);
    return s.kind === 'ready' ? s : null;
  }

  /**
   * Patches that write migrated `data` and the current `customVersion` for every older element
   * whose migration validates. Applied on load and registration, outside undo history; the next
   * save persists them (plugin-api.md §4.3).
   */
  migrationPatches(doc: CanvasDocument): Patch[] {
    const patches: Patch[] = [];
    for (const el of Object.values(doc.elements)) {
      if (el.type !== 'custom') continue;
      const s = this.status(el);
      if (s.kind === 'ready' && s.migratedData !== undefined) {
        patches.push({
          kind: 'element',
          id: el.id,
          value: { ...el, customVersion: s.model.version, data: s.migratedData },
        });
      }
    }
    return patches;
  }

  /**
   * Validation for a command that turned `prev` (absent for an insert) into `next`. Fatal issues
   * only when `data`, `customType` or `customVersion` changed (plugin-api.md §4.2):
   *  - registered type: `data` must be written at the current version and pass `dataSchema`;
   *  - unregistered or newer type: inserting preserves the element (paste, undo of a delete),
   *    but its `data` cannot be changed.
   */
  changeIssues(next: CustomElement, prev: Element | undefined): ValidationIssue[] {
    const base = `/elements/${next.id}`;
    if (
      prev?.type === 'custom' &&
      prev.data === next.data &&
      prev.customType === next.customType &&
      prev.customVersion === next.customVersion
    ) {
      return [];
    }
    const model = this.catalog?.elementModel(next.customType);
    const insert = prev === undefined;
    if (!model) {
      return insert
        ? []
        : [
            {
              path: `${base}/data`,
              message: `"${next.customType}" is not registered, so its data cannot be changed`,
            },
          ];
    }
    if (next.customVersion > model.version) {
      return insert
        ? []
        : [
            {
              path: `${base}/data`,
              message: `written by a newer version of "${next.customType}"; its data cannot be changed`,
            },
          ];
    }
    if (next.customVersion < model.version) {
      return [
        {
          path: `${base}/customVersion`,
          message: `must be ${model.version}, the current version of "${next.customType}"`,
        },
      ];
    }
    const parsed = parse(model, next.data);
    if (parsed.success) return [];
    return parsed.error.issues.map((i) => ({
      path: [`${base}/data`, ...i.path.map(String)].join('/'),
      message: i.message,
    }));
  }
}
