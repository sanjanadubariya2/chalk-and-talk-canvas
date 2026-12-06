import { useSyncExternalStore } from 'react';
import type { EngineCore } from '../engine-core';
import type { CanvasDocument } from '../model/types';

/**
 * Subscribe a component to a slice of the engine document. The document is immutable, so
 * selecting a sub-object returns a stable reference until it changes. Selectors must not build
 * new objects on every call (React would re-render forever); select existing values.
 */
export function useEngineSelector<T>(engine: EngineCore, selector: (doc: CanvasDocument) => T): T {
  return useSyncExternalStore(
    (onChange) => engine.store.subscribe(() => onChange()),
    () => selector(engine.doc),
    () => selector(engine.doc),
  );
}
