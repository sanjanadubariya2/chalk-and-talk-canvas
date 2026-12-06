import { CUSTOM_TYPE } from '@cat/contracts';
import type { SnapProvider, ToolDefinition } from '../../plugins/plugin-api';
import type {
  CanvasPlugin,
  CustomElementDefinition,
  OverlayDefinition,
  PluginRegistry,
} from './plugin-api';

/** The registry also serves the engine core (`PluginCatalog`) and the canvas (overlays). */
export interface AppPluginRegistry extends PluginRegistry {
  elementModel(customType: string): CustomElementDefinition | undefined;
  snapProviders(): readonly SnapProvider[];
  overlays(): readonly OverlayDefinition[];
}

const packageOf = (id: string): string => id.slice(0, id.indexOf('/'));

function checkId(kind: string, id: unknown, pkg: string | null): string {
  if (typeof id !== 'string' || !CUSTOM_TYPE.test(id)) {
    throw new Error(`${kind} id ${JSON.stringify(id)} must be "<package>/<name>"`);
  }
  if (pkg !== null && packageOf(id) !== pkg) {
    throw new Error(`${kind} "${id}" must use its plugin's package prefix "${pkg}/"`);
  }
  return id;
}

/**
 * Creates the app's plugin registry (plugin-api.md §3). One per app: pass it to `EngineCore`
 * (`{ measureText, plugins }`) and to `<CanvasView plugins>`. Registration validates every id
 * before changing anything, so a rejected plugin leaves the registry as it was.
 */
export function createPluginRegistry(): AppPluginRegistry {
  const plugins = new Map<string, CanvasPlugin>();
  const tools = new Map<string, ToolDefinition>();
  const elements = new Map<string, CustomElementDefinition>();
  const overlays = new Map<string, OverlayDefinition>();
  const snaps = new Map<string, SnapProvider>();
  const listeners = new Set<() => void>();
  let snapList: SnapProvider[] = [];
  let overlayList: OverlayDefinition[] = [];
  let toolList: ToolDefinition[] = [];

  const changed = () => {
    toolList = [...tools.values()];
    overlayList = [...overlays.values()];
    snapList = [...snaps.values()];
    for (const l of [...listeners]) l();
  };

  return {
    registerPlugin(plugin) {
      const id = checkId('plugin', plugin.id, null);
      // Not wired yet (A2-T3 follow-up PRs, plugin-api.md §12): refuse rather than ignore them.
      if (plugin.overlays?.length) throw new Error('plugin overlays are not available yet');
      if (plugin.snapProviders?.length) throw new Error('snap providers are not available yet');
      if (plugins.has(id)) throw new Error(`plugin "${id}" is already registered`);
      const pkg = packageOf(id);
      const check = <T>(
        kind: string,
        map: Map<string, T>,
        items: readonly T[],
        key: (t: T) => string,
      ) => {
        const seen = new Set<string>();
        for (const item of items) {
          const k = checkId(kind, key(item), pkg);
          if (map.has(k) || seen.has(k)) throw new Error(`${kind} "${k}" is already registered`);
          seen.add(k);
        }
      };
      const toolDefs = plugin.tools ?? [];
      const elementDefs = plugin.elementTypes ?? [];
      const overlayDefs = plugin.overlays ?? [];
      const snapDefs = plugin.snapProviders ?? [];
      check('tool', tools, toolDefs, (t) => t.id);
      check('custom element type', elements, elementDefs, (d) => d.customType);
      check('overlay', overlays, overlayDefs, (o) => o.id);
      check('snap provider', snaps, snapDefs, (s) => s.id);
      for (const d of elementDefs) {
        if (!Number.isInteger(d.version) || d.version < 1) {
          throw new Error(`"${d.customType}" version must be an integer ≥ 1`);
        }
      }

      plugins.set(id, plugin);
      for (const t of toolDefs) tools.set(t.id, t);
      for (const d of elementDefs) elements.set(d.customType, d);
      for (const o of overlayDefs) overlays.set(o.id, o);
      for (const s of snapDefs) snaps.set(s.id, s);
      changed();

      let registered = true;
      return () => {
        if (!registered) return;
        registered = false;
        plugins.delete(id);
        for (const t of toolDefs) tools.delete(t.id);
        for (const d of elementDefs) elements.delete(d.customType);
        for (const o of overlayDefs) overlays.delete(o.id);
        for (const s of snapDefs) snaps.delete(s.id);
        changed();
      };
    },
    tool: (id) => tools.get(id),
    tools: () => toolList,
    elementType: (customType) => elements.get(customType),
    elementModel: (customType) => elements.get(customType),
    snapProviders: () => snapList,
    overlays: () => overlayList,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
