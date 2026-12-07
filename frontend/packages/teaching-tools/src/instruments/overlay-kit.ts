import type { Box } from '@cat/canvas-engine';
import type { OverlayDefinition, OverlayHost } from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import {
  dragPose,
  nudgePose,
  rotatePose,
  twoPointerPose,
  type InstrumentPose,
} from '../interaction/instrument-pose';
import { degToRad } from '../transitional/engine-geometry';
import { add, rotateAbout, sub } from '../transitional/vec2';
import type { InstrumentKey, InstrumentStore, InstrumentsState } from './store';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** An SVG element with attributes. Built with `createElementNS`, never from markup. */
export function svg<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Readonly<Record<string, string | number>> = {},
): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

/** An SVG text label, set with `textContent`. */
export function svgText(
  doc: Document,
  text: string,
  attrs: Readonly<Record<string, string | number>>,
): SVGTextElement {
  const el = svg(doc, 'text', attrs);
  el.textContent = text;
  return el;
}

/**
 * Marks an SVG shape as a grab area. Only these shapes take pointer events, so drawing right next
 * to an instrument edge still reaches the canvas, where the snap provider applies.
 */
export function grab<E extends SVGElement>(el: E, part: string): E {
  el.dataset.part = part;
  el.style.pointerEvents = 'auto';
  el.style.touchAction = 'none';
  return el;
}

/**
 * The layer box (unrotated, rotated about its centre like an element) that puts the local point
 * `anchorLocal` of a `size` box at `anchorWorld`, turned by `angle`.
 */
export function frameAt(
  anchorWorld: Vec2,
  angle: number,
  size: { readonly width: number; readonly height: number },
  anchorLocal: Vec2,
): { readonly box: Box; readonly rotation: number } {
  const centreLocal = { x: size.width / 2, y: size.height / 2 };
  const offset = sub(centreLocal, anchorLocal);
  const centre = add(anchorWorld, rotateAbout(offset, { x: 0, y: 0 }, angle));
  return {
    box: {
      x: centre.x - size.width / 2,
      y: centre.y - size.height / 2,
      width: size.width,
      height: size.height,
    },
    rotation: angle,
  };
}

/** Degrees for speech and labels: 0 to 359, rounded. */
export function spokenDegrees(radians: number): number {
  const d = Math.round((radians * 180) / Math.PI) % 360;
  return d < 0 ? d + 360 : d === 0 ? 0 : d;
}

/** One instrument's view: what the shared overlay code needs to know about it. */
export interface InstrumentView<K extends InstrumentKey> {
  readonly key: K;
  /** Its toolbar tool; choosing it shows the instrument. */
  readonly toolId: string;
  /** `aria-roledescription`, such as "ruler". */
  readonly roleDescription: string;
  /** For the hide button: "Hide ruler". */
  readonly hideLabel: string;
  /** Layer placement for a pose. */
  frame(pose: Pose<K>): { readonly box: Box; readonly rotation: number };
  /** A key for the content's shape; the content is rebuilt only when it changes. */
  shapeKey(pose: Pose<K>): string;
  /** Fills the SVG (local units = world units). Grab areas use `grab(el, part)`. */
  build(doc: Document, root: SVGSVGElement, pose: Pose<K>): void;
  /** Accessible name, including the current reading. */
  label(pose: Pose<K>): string;
  /** The rigid part of the pose, for moving and rotating. */
  rigid(pose: Pose<K>): InstrumentPose;
  withRigid(pose: Pose<K>, rigid: InstrumentPose): Pose<K>;
  /** The point the rotate handle turns about. */
  pivot(pose: Pose<K>): Vec2;
  /** The pose with its anchor at `centre`, for showing the instrument in view. */
  placedAt(pose: Pose<K>, centre: Vec2): Pose<K>;
  /** Drags on instrument-specific parts (a protractor arm, a compass pencil). */
  dragPart?(part: string, start: Pose<K>, from: Vec2, to: Vec2): Pose<K> | null;
  /** Taps on instrument-specific controls (a set square's shape switch). */
  tap?(part: string, pose: Pose<K>): Pose<K> | null;
  /** Instrument-specific keys. Returns the new pose, `'handled'`, or `null` when not handled. */
  onKey?(
    key: string,
    shift: boolean,
    pose: Pose<K>,
    actions: InstrumentActions,
  ): Pose<K> | 'handled' | null;
}

export type Pose<K extends InstrumentKey> = InstrumentsState[K]['pose'];

/** What an instrument can do besides moving: draw through the engine, and speak. */
export interface InstrumentActions {
  readonly host: OverlayHost;
  announce(text: string): void;
}

/** Announcements at most every 500 ms while dragging (accessibility.md S7). */
const ANNOUNCE_INTERVAL_MS = 500;

/**
 * An `OverlayDefinition` for one instrument: a world layer that follows the instrument's pose,
 * an accessible group that takes keyboard focus, pointer gestures (move, rotate, two-finger move
 * and rotate, and the view's own parts), keys (arrows move, `[` `]` rotate, Esc returns focus to
 * the canvas), a hide button, and a polite live region with the reading.
 */
export function instrumentOverlay<K extends InstrumentKey>(
  id: string,
  store: InstrumentStore,
  view: InstrumentView<K>,
): OverlayDefinition {
  return {
    id,
    mount(host) {
      const read = () => store.get()[view.key] as InstrumentsState[K];
      const write = (pose: Pose<K>) =>
        store.update(view.key, { pose } as unknown as Partial<InstrumentsState[K]>);

      const layer = host.createWorldLayer({ ...view.frame(read().pose), sizing: 'scale' });
      const doc = layer.element.ownerDocument;
      const group = doc.createElement('div');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-roledescription', view.roleDescription);
      group.tabIndex = 0;
      Object.assign(group.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
      const root = svg(doc, 'svg', { width: '100%', height: '100%' });
      root.style.overflow = 'visible';
      root.style.pointerEvents = 'none';
      const hide = doc.createElement('button');
      hide.type = 'button';
      hide.textContent = '×';
      hide.setAttribute('aria-label', view.hideLabel);
      Object.assign(hide.style, {
        position: 'absolute',
        top: '0',
        right: '0',
        pointerEvents: 'auto',
        minWidth: '24px',
        minHeight: '24px',
      });
      const live = doc.createElement('span');
      live.setAttribute('aria-live', 'polite');
      Object.assign(live.style, {
        position: 'absolute',
        width: '1px',
        height: '1px',
        overflow: 'hidden',
        clipPath: 'inset(50%)',
        whiteSpace: 'nowrap',
      });
      group.append(root, hide, live);
      layer.element.appendChild(group);

      let lastAnnounce = -Infinity;
      let pending: ReturnType<typeof setTimeout> | null = null;
      const say = (text: string) => {
        live.textContent = text;
        lastAnnounce = Date.now();
      };
      const announce = (text: string) => {
        if (pending) clearTimeout(pending);
        pending = null;
        const wait = lastAnnounce + ANNOUNCE_INTERVAL_MS - Date.now();
        if (wait <= 0) say(text);
        else pending = setTimeout(() => say(text), wait);
      };
      const actions: InstrumentActions = { host, announce };

      let shape = '';
      const render = () => {
        const state = read();
        const shown = state.pageId !== null && state.pageId === host.pageId();
        layer.element.style.display = shown ? '' : 'none';
        if (!shown) return;
        layer.update(view.frame(state.pose));
        const nextShape = view.shapeKey(state.pose);
        if (nextShape !== shape) {
          shape = nextShape;
          root.replaceChildren();
          const { box } = view.frame(state.pose);
          root.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
          view.build(doc, root, state.pose);
        }
        group.setAttribute('aria-label', view.label(state.pose));
      };

      /** Shows the instrument in the middle of the view when its tool is chosen. */
      const showIfChosen = (toolId: string) => {
        if (toolId !== view.toolId) return;
        const state = read();
        const pageId = host.pageId();
        if (state.pageId === pageId) return;
        const rect = layer.element.parentElement?.getBoundingClientRect();
        const centre = host.screenToWorld({
          x: (rect?.width ?? 0) / 2,
          y: (rect?.height ?? 0) / 2,
        });
        store.update(view.key, {
          pageId,
          pose: view.placedAt(state.pose, centre),
        } as unknown as Partial<InstrumentsState[K]>);
      };

      const toWorld = (e: { clientX: number; clientY: number }): Vec2 => {
        const rect = layer.element.parentElement?.getBoundingClientRect();
        return host.screenToWorld({
          x: e.clientX - (rect?.left ?? 0),
          y: e.clientY - (rect?.top ?? 0),
        });
      };

      // Gestures are computed from the pose and pointers at gesture start, so they do not drift.
      const pointers = new Map<number, { start: Vec2; now: Vec2 }>();
      let gesture: { part: string; start: Pose<K> } | null = null;
      const restart = () => {
        for (const p of pointers.values()) p.start = p.now;
        if (gesture) gesture.start = read().pose;
      };
      const onDown = (e: PointerEvent) => {
        const part = (e.target as Element | null)
          ?.closest('[data-part]')
          ?.getAttribute('data-part');
        if (!part) return;
        e.preventDefault();
        e.stopPropagation();
        group.focus({ preventScroll: true });
        (e.target as Element).setPointerCapture?.(e.pointerId);
        const tapped = view.tap?.(part, read().pose) ?? null;
        if (tapped) {
          write(tapped);
          announce(view.label(tapped));
          return;
        }
        const p = toWorld(e);
        pointers.set(e.pointerId, { start: p, now: p });
        if (!gesture) gesture = { part, start: read().pose };
        else restart(); // a second finger: carry on from here
      };
      const onMove = (e: PointerEvent) => {
        const pointer = pointers.get(e.pointerId);
        if (!pointer || !gesture) return;
        pointer.now = toWorld(e);
        const start = gesture.start;
        const rigid = view.rigid(start);
        const [a, b] = [...pointers.values()];
        let next: Pose<K> | null;
        if (a && b) {
          next = view.withRigid(
            start,
            twoPointerPose(rigid, a.start, b.start, a.now, b.now, {
              snapStep: degToRad(15),
              snapThreshold: degToRad(2),
            }),
          );
        } else if (gesture.part === 'body') {
          next = view.withRigid(start, dragPose(rigid, pointer.start, pointer.now));
        } else if (gesture.part === 'rotate') {
          next = view.withRigid(
            start,
            rotatePose(rigid, view.pivot(start), pointer.start, pointer.now, {
              snapStep: degToRad(15),
              snapThreshold: degToRad(2),
            }),
          );
        } else {
          next = view.dragPart?.(gesture.part, start, pointer.start, pointer.now) ?? null;
        }
        if (next) {
          write(next);
          announce(view.label(next));
        }
      };
      const onUp = (e: PointerEvent) => {
        if (!pointers.delete(e.pointerId)) return;
        if (pointers.size === 0) gesture = null;
        else restart();
      };
      const onKey = (e: KeyboardEvent) => {
        const pose = read().pose;
        const own = view.onKey?.(e.key, e.shiftKey, pose, actions) ?? null;
        if (own === 'handled') {
          e.preventDefault();
          render();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          host.focusCanvas();
          return;
        }
        const next =
          own ??
          (() => {
            const moved = nudgePose(view.rigid(pose), e);
            return moved ? view.withRigid(pose, moved) : null;
          })();
        if (!next) return;
        e.preventDefault();
        write(next);
        announce(view.label(next));
      };
      const onHide = () => {
        store.update(view.key, { pageId: null } as Partial<InstrumentsState[K]>);
        host.focusCanvas();
      };

      group.addEventListener('pointerdown', onDown);
      group.addEventListener('pointermove', onMove);
      group.addEventListener('pointerup', onUp);
      group.addEventListener('pointercancel', onUp);
      group.addEventListener('keydown', onKey);
      hide.addEventListener('click', onHide);
      const stops = [
        store.subscribe(render),
        host.onViewportChange(render),
        host.onToolChange((toolId) => {
          showIfChosen(toolId);
          render();
        }),
      ];
      showIfChosen(host.activeToolId());
      render();
      return () => {
        stops.forEach((stop) => stop());
        if (pending) clearTimeout(pending);
        layer.destroy();
      };
    },
  };
}
