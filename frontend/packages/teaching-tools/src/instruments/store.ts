import type { PageId } from '@cat/canvas-engine';
import type { CompassArc } from '../geometry/compass';
import type { ProtractorPose } from '../geometry/protractor';
import type { RulerPose } from '../geometry/ruler';
import type { SetSquarePose } from '../geometry/set-square';

/**
 * Where the instruments are (A4-T2). Not persisted (schema §4.7): only the lines and strokes they
 * help draw are. One store per plugin instance, shared by its overlays, tools and snap providers.
 */
export interface Placed<P> {
  /** The page the instrument is on, or `null` while it is hidden. */
  readonly pageId: PageId | null;
  readonly pose: P;
}

/** The compass: needle, opening (radius) and pencil direction. `sweep` is unused (always 0). */
export type CompassPose = Pick<CompassArc, 'pivot' | 'radius' | 'startAngle'>;

/** A protractor with its measuring arm, a reading in degrees on the outer scale. */
export interface ProtractorState extends ProtractorPose {
  readonly arm: number;
}

export interface InstrumentsState {
  readonly ruler: Placed<RulerPose>;
  readonly protractor: Placed<ProtractorState>;
  readonly setSquare: Placed<SetSquarePose>;
  readonly compass: Placed<CompassPose>;
}

export type InstrumentKey = keyof InstrumentsState;

export interface InstrumentStore {
  get(): InstrumentsState;
  update<K extends InstrumentKey>(key: K, next: Partial<InstrumentsState[K]>): void;
  subscribe(listener: () => void): () => void;
}

const ORIGIN = { x: 0, y: 0 };

export function initialInstruments(cm: number): InstrumentsState {
  return {
    ruler: { pageId: null, pose: { origin: ORIGIN, angle: 0, length: 30 * cm } },
    protractor: {
      pageId: null,
      pose: { center: ORIGIN, angle: 0, radius: 6 * cm, kind: 180, arm: 60 },
    },
    setSquare: { pageId: null, pose: { origin: ORIGIN, angle: 0, size: 12 * cm, kind: '45' } },
    compass: { pageId: null, pose: { pivot: ORIGIN, radius: 4 * cm, startAngle: 0 } },
  };
}

export function createInstrumentStore(initial: InstrumentsState): InstrumentStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    update(key, next) {
      state = { ...state, [key]: { ...state[key], ...next } };
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
