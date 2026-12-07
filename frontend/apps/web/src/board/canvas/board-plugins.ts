import type { Capabilities } from '@cat/api-client';
import type { CanvasPlugin, PluginRegistry } from '@cat/canvas-engine/view';
import {
  DOCUMENTS_PLUGIN_ID,
  createBrowserPdfRasteriser,
  createDocumentsPlugin,
} from '@cat/curriculum';
import type { FeatureFlags } from '../../shell/registry';

/** What decides whether a board plugin is on: client flags and server capabilities. */
export interface BoardPluginGate {
  readonly flags: FeatureFlags;
  readonly capabilities: Capabilities | undefined;
}

/**
 * One canvas plugin the board screen registers (plugin-api.md §3). The board has one registry,
 * shared by the engine and the canvas; every plugin is added here and nowhere else.
 *
 * To add a plugin (for example Agent 4's instruments): add an entry with the plugin's id, the gate
 * it ships behind (`flags.teachingTools` for teaching tools) and a `create` that builds it.
 */
export interface BoardPluginEntry {
  /** The id of the plugin `create` returns. */
  readonly id: string;
  /** True while the plugin may be used. Re-checked whenever flags or capabilities change. */
  readonly enabled: (gate: BoardPluginGate) => boolean;
  /** Builds the plugin. Called each time it is registered. */
  readonly create: () => CanvasPlugin;
}

export const BOARD_PLUGINS: readonly BoardPluginEntry[] = [
  {
    // PDF pages (A5-T3, CR-A5-11): only while the server offers PDF import.
    id: DOCUMENTS_PLUGIN_ID,
    enabled: ({ capabilities }) => capabilities?.features.pdfImport === true,
    create: () => createDocumentsPlugin(createBrowserPdfRasteriser()),
  },
];

/**
 * Registers the entries that are enabled and returns the function that unregisters them. An entry
 * that fails to register (a duplicate id, an invalid plugin) is reported through `onError` and
 * skipped, so one broken plugin never stops the board from opening.
 */
export function registerBoardPlugins(
  registry: Pick<PluginRegistry, 'registerPlugin'>,
  entries: readonly BoardPluginEntry[],
  gate: BoardPluginGate,
  onError: (id: string, error: unknown) => void,
): () => void {
  const offs: (() => void)[] = [];
  for (const entry of entries) {
    if (!entry.enabled(gate)) continue;
    try {
      offs.push(registry.registerPlugin(entry.create()));
    } catch (error) {
      onError(entry.id, error);
    }
  }
  return () => {
    for (const off of offs.reverse()) off();
  };
}

/** A stable key of which entries are enabled, so registration only redoes when that changes. */
export function enabledKey(entries: readonly BoardPluginEntry[], gate: BoardPluginGate): string {
  return entries
    .filter((e) => e.enabled(gate))
    .map((e) => e.id)
    .join(' ');
}
