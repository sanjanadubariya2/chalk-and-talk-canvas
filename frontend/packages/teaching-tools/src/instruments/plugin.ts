import type { CanvasPlugin } from '@cat/canvas-engine/view';
import { CSS_PX_PER_CM } from '../geometry/ruler';
import { instrumentOverlay } from './overlay-kit';
import type { SnapProvider } from '@cat/canvas-engine';
import { createEdgeSnapProvider } from './snap';
import { createInstrumentStore, initialInstruments, type InstrumentStore } from './store';
import { instrumentTools } from './tools';
import { compassView, protractorView, rulerView, setSquareView } from './views';

export interface InstrumentsPlugin {
  /** Register with `registry.registerPlugin(plugin)`. */
  readonly plugin: CanvasPlugin;
  /** Where the instruments are. Not persisted. */
  readonly store: InstrumentStore;
  /** The edge snap provider for pen, line and shape gestures (plugin-api.md §5.1), registered in `plugin.snapProviders`. */
  readonly snapProvider: SnapProvider;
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
    snapProviders: [snapProvider],
  };
  return { plugin, store, snapProvider };
}
