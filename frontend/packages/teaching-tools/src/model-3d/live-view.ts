/**
 * The live 3D view of a `teaching-tools/model-3d` element (A4-T4), mounted by `openEditor` in an
 * interactive, screen-sized world layer (plugin-api.md §8). It draws with the tab's one shared
 * Three.js renderer (`renderer.ts`) and copies each frame into its own 2D canvas, so opening it
 * creates no second WebGL context.
 *
 * - Drag rotates, pinch and wheel zoom; arrow keys, `+`, `−` and Home do the same (WCAG 2.5.1),
 *   and so do the buttons. The camera is announced in a polite live region.
 * - Esc (handled by the canvas) or Done closes it. Closing writes the camera back as one
 *   `updateElements`: one undo step, and none when the camera did not change.
 * - One live view at a time: opening another closes this one.
 *
 * DOM is built with `createElement` and `textContent` only; every label comes from this file or
 * the built-in model table (plugin-api.md §1.6).
 */
import type { CustomElement, EngineCore } from '@cat/canvas-engine';
import type { OverlayHost, ScreenRect } from '@cat/canvas-engine/view';
import { describeCamera, dragCamera, keyCamera, normalizeCamera, zoomCamera } from './camera';
import { Model3dDataSchema, type Model3dCamera, type Model3dData } from './data';
import { builtinModel } from './models';
import type { ModelRenderer } from './renderer';

/** Auto-rotate speed, degrees per second. */
export const AUTO_ROTATE_DEG_PER_S = 20;
/** Wheel zoom: the distance is multiplied by `exp(deltaY × this)`. */
const WHEEL_ZOOM = 0.0015;

export interface LiveViewDeps {
  prefersReducedMotion(): boolean;
  requestFrame(cb: (time: number) => void): number;
  cancelFrame(id: number): void;
}

export const browserLiveDeps: LiveViewDeps = {
  prefersReducedMotion: () =>
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),
};

let current: (() => void) | null = null;

/** Closes the open live view, if any. */
export function closeLiveView(): void {
  current?.();
}

/** True while a live view is open. */
export function isLiveViewOpen(): boolean {
  return current !== null;
}

const sameCamera = (a: Model3dCamera, b: Model3dCamera) =>
  a.yaw === b.yaw && a.pitch === b.pitch && a.distance === b.distance;

function button(label: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.className = 'cat-model3d-button';
  Object.assign(b.style, {
    minWidth: '44px',
    minHeight: '44px',
    font: '600 16px system-ui, sans-serif',
    color: '#0F172A',
    background: '#FFFFFF',
    border: '1px solid #475569',
    borderRadius: '8px',
    cursor: 'pointer',
  });
  b.addEventListener('click', onClick);
  return b;
}

function currentModel(engine: EngineCore, id: string): CustomElement<Model3dData> | null {
  const el = engine.doc.elements[id];
  if (el?.type !== 'custom') return null;
  const parsed = Model3dDataSchema.safeParse(el.data);
  return parsed.success ? { ...el, data: parsed.data } : null;
}

/**
 * Opens the live view of `el` in `host` and returns the function that closes it. Closes any
 * other live view first.
 */
export function openLiveView(
  el: CustomElement<Model3dData>,
  host: OverlayHost,
  models: ModelRenderer,
  deps: LiveViewDeps = browserLiveDeps,
): () => void {
  current?.();
  const spec = builtinModel(el.data.model.id);
  const engine = host.engine;
  const reducedMotion = deps.prefersReducedMotion();
  const name = spec?.name ?? '3D model';

  let camera = normalizeCamera(el.data.camera);
  let autoRotate = el.data.autoRotate;
  // The baseline is the camera as shown, so opening and closing alone changes nothing.
  const opened = { camera, autoRotate };
  let closed = false;

  const layer = host.createWorldLayer({
    box: { x: el.x, y: el.y, width: el.width, height: el.height },
    rotation: el.rotation,
    interactive: true,
    label: `${name}, 3D view`,
    sizing: 'resize',
  });

  // ---- DOM -----------------------------------------------------------------------------------
  const root = document.createElement('div');
  root.tabIndex = 0;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-roledescription', '3D view');
  root.setAttribute(
    'aria-label',
    `${name}. Drag or use the arrow keys to turn, plus and minus to zoom, Home to reset, Escape to close.`,
  );
  Object.assign(root.style, {
    position: 'absolute',
    inset: '0',
    outline: '3px solid #2563EB',
    outlineOffset: '0',
    borderRadius: '4px',
    overflow: 'hidden',
    touchAction: 'none',
    background: el.data.background ?? 'transparent',
  });

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });

  const message = document.createElement('p');
  Object.assign(message.style, {
    position: 'absolute',
    inset: '0',
    margin: '0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '12px',
    textAlign: 'center',
    font: '16px system-ui, sans-serif',
    color: '#0F172A',
    background: '#F8FAFC',
  });
  message.textContent = `Loading ${name}…`;

  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  Object.assign(status.style, {
    position: 'absolute',
    left: '8px',
    top: '8px',
    margin: '0',
    padding: '4px 8px',
    font: '14px system-ui, sans-serif',
    color: '#0F172A',
    background: 'rgba(255, 255, 255, 0.9)',
    borderRadius: '6px',
  });

  const bar = document.createElement('div');
  Object.assign(bar.style, {
    position: 'absolute',
    left: '8px',
    right: '8px',
    bottom: '8px',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
    justifyContent: 'center',
  });

  const setCamera = (next: Model3dCamera) => {
    if (sameCamera(next, camera)) return;
    camera = next;
    status.textContent = `${name}: ${describeCamera(camera)}`;
    schedule();
  };
  const onKeyCamera = (key: string) => {
    const next = keyCamera(camera, key);
    if (next) setCamera(normalizeCamera(next));
  };

  const spin = button('Auto-rotate', 'Spin', () => {
    autoRotate = !autoRotate;
    spin.setAttribute('aria-pressed', String(autoRotate));
    schedule();
  });
  spin.setAttribute('aria-pressed', String(autoRotate));
  bar.append(
    button('Turn left', '⟲', () => onKeyCamera('ArrowLeft')),
    button('Turn right', '⟳', () => onKeyCamera('ArrowRight')),
    button('Tilt up', '↑', () => onKeyCamera('ArrowUp')),
    button('Tilt down', '↓', () => onKeyCamera('ArrowDown')),
    button('Zoom in', '+', () => onKeyCamera('+')),
    button('Zoom out', '−', () => onKeyCamera('-')),
    button('Reset view', 'Reset', () => onKeyCamera('Home')),
  );
  // Reduced motion: no auto-rotate, and no control for it.
  if (!reducedMotion) bar.append(spin);
  bar.append(
    button('Close 3D view', 'Done', () => {
      close();
      host.focusCanvas();
    }),
  );

  status.textContent = `${name}: ${describeCamera(camera)}`;
  root.append(canvas, message, status, bar);
  layer.element.append(root);

  // ---- Rendering -----------------------------------------------------------------------------
  const target = canvas.getContext('2d');
  let ready = false;
  let rect: ScreenRect | null = null;
  let frame: number | null = null;
  let spinAngle = 0;
  let lastTime: number | null = null;

  const draw = (time: number) => {
    frame = null;
    if (closed || !ready || !rect || !spec || !target) return;
    const spinning = autoRotate && !reducedMotion;
    if (spinning && lastTime !== null) {
      spinAngle += ((time - lastTime) / 1000) * ((AUTO_ROTATE_DEG_PER_S * Math.PI) / 180);
    }
    lastTime = spinning ? time : null;
    const drawn = models.drawFrame(target, {
      spec,
      camera,
      background: el.data.background,
      spin: spinAngle,
    });
    if (drawn && spinning) schedule();
  };
  function schedule() {
    if (frame === null && !closed) frame = deps.requestFrame(draw);
  }

  const stopRect = layer.onScreenRect((r) => {
    rect = r;
    canvas.width = Math.max(1, Math.round(r.width * r.devicePixelRatio));
    canvas.height = Math.max(1, Math.round(r.height * r.devicePixelRatio));
    schedule();
  });

  const showMessage = (text: string) => {
    message.textContent = text;
    if (!message.isConnected) root.insertBefore(message, status);
  };
  const stopContext = models.onContextEvent((event) => {
    if (event === 'lost') {
      showMessage('The 3D view is paused while the graphics restart.');
    } else if (event === 'restored') {
      message.remove();
      schedule();
    } else {
      // The shared renderer was freed (the board closed): this view cannot draw any more.
      close();
    }
  });

  if (!spec) {
    showMessage('This 3D model is not available.');
  } else if (!target) {
    showMessage('The 3D view could not be shown.');
  } else {
    models
      .ready()
      .then((ok) => {
        if (closed) return;
        if (!ok) {
          showMessage('The 3D view needs WebGL, which this browser does not provide.');
          return;
        }
        ready = true;
        message.remove();
        schedule();
      })
      .catch(() => {
        if (!closed) showMessage('The 3D view could not be loaded.');
      });
  }

  // ---- Input ---------------------------------------------------------------------------------
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: { camera: Model3dCamera; x: number; y: number; spread: number | null } | null = null;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
  };
  const centre = () => {
    const ps = [...pointers.values()];
    return {
      x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
      y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
    };
  };
  const restart = () => {
    if (pointers.size === 0) {
      gesture = null;
      return;
    }
    const c = centre();
    gesture = { camera, x: c.x, y: c.y, spread: spread() };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (pointers.size >= 2) return;
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    root.focus({ preventScroll: true });
    restart();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const c = centre();
    let next = dragCamera(gesture.camera, c.x - gesture.x, c.y - gesture.y);
    const s = spread();
    if (s !== null && gesture.spread !== null && s > 0) {
      next = zoomCamera(next, gesture.spread / s);
    }
    setCamera(next);
  });
  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    restart();
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      setCamera(zoomCamera(camera, Math.exp(e.deltaY * WHEEL_ZOOM)));
    },
    { passive: false },
  );

  root.addEventListener('keydown', (e) => {
    if (e.target !== root || e.altKey || e.ctrlKey || e.metaKey) return;
    // Escape is left to bubble: the canvas closes the editor and takes focus back.
    if (keyCamera(camera, e.key)) {
      e.preventDefault();
      e.stopPropagation();
      onKeyCamera(e.key);
    }
  });

  // Follow the element when it is moved, resized or rotated while open (undo, another tab).
  const stopDoc = engine.store.subscribe((_doc, changes) => {
    if (!changes.elements.has(el.id)) return;
    const now = engine.doc.elements[el.id];
    if (now?.type !== 'custom') return;
    layer.update({
      box: { x: now.x, y: now.y, width: now.width, height: now.height },
      rotation: now.rotation,
    });
  });

  // ---- Close ---------------------------------------------------------------------------------
  function close(): void {
    if (closed) return;
    closed = true;
    if (current === close) current = null;
    if (frame !== null) deps.cancelFrame(frame);
    stopRect();
    stopDoc();
    stopContext();
    layer.destroy();
    const latest = currentModel(engine, el.id);
    if (!latest) return;
    const changedCamera = !sameCamera(camera, opened.camera);
    const changedSpin = autoRotate !== opened.autoRotate;
    if (!changedCamera && !changedSpin) return;
    try {
      engine.commands.updateElements(
        [{ id: el.id, changes: { data: { ...latest.data, camera: { ...camera }, autoRotate } } }],
        { label: 'Turn 3D model' },
      );
    } catch (err) {
      // A locked or read-only board refuses the change; the view still closes.
      globalThis.reportError?.(err);
    }
  }

  current = close;
  root.focus({ preventScroll: true });
  return close;
}
