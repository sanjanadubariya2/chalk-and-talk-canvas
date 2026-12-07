import type { CanvasPlugin } from '@cat/canvas-engine/view';
import { CSS_PX_PER_CM } from '../geometry/ruler';
import { instrumentOverlay } from './overlay-kit';
import { createEdgeSnapProvider, type EdgeSnapProvider } from './snap';
import { createInstrumentStore, initialInstruments, type InstrumentStore } from './store';
import { instrumentTools } from './tools';
import { compassView, protractorView, rulerView, setSquareView } from './views';

export interface InstrumentsPlugin {
  /** Register with `registry.registerPlugin(plugin)`. */
  readonly plugin: CanvasPlugin;
  /** Where the instruments are. Not persisted. */
  readonly store: InstrumentStore;
  /**
   * The edge snap provider for pen, line and shape gestures (plugin-api.md §5.1). It joins
   * `plugin.snapProviders` once the engine accepts snap providers (A2-T3 snapping, PR #62).
   */
  readonly snapProvider: EdgeSnapProvider;
}

/**
 * The ruler, protractor, set square and compass (A4-T2, plugin-api.md §5.2): a tool, an overlay
 * and edge snapping for each. Choosing an instrument's tool shows it in the middle of the view; it
 * stays on the page, for the pen and line tools too, until its hide button is pressed. The marks
 * are ordinary `line` and `stroke` elements.
 */
export function createInstrumentsPlugin(): InstrumentsPlugin {
  const store = createInstrumentStore(initialInstruments(CSS_PX_PER_CM));
  const snapProvider = createEdgeSnapProvider(store);
  const plugin: CanvasPlugin = {
    id: 'teaching-tools/instruments',
    tools: instrumentTools(store),
    overlays: [
      instrumentOverlay('teaching-tools/ruler', store, rulerView),
      instrumentOverlay('teaching-tools/protractor', store, protractorView),
      instrumentOverlay('teaching-tools/set-square', store, setSquareView),
      instrumentOverlay('teaching-tools/compass', store, compassView()),
    ],
  };
  return { plugin, store, snapProvider };
}
