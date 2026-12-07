/**
 * Test-only fakes for `teaching-tools/model-3d` (not exported from the package). jsdom has no
 * WebGL and no 2D canvas, so the WebGL renderer and 2D contexts are recording fakes; the Three.js
 * module itself is real and is passed in by the test.
 */
import { vi } from 'vitest';
import type { ModelRendererDeps } from '../model-3d/renderer';
import type { Three } from '../model-3d/scene';

/** Makes `canvas.getContext('2d')` return a recording fake. Returns the shared `drawImage` mock. */
export function fake2dCanvas() {
  const drawImage = vi.fn();
  const clearRect = vi.fn();
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return { canvas: this, drawImage, clearRect } as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  return { drawImage, clearRect, restore: () => spy.mockRestore() };
}

/** Renderer dependencies with a recording WebGL renderer, or one that throws (no WebGL). */
export function fakeRendererDeps(T: Three, options: { failWebGl?: boolean } = {}) {
  const render = vi.fn();
  const dispose = vi.fn();
  const forceContextLoss = vi.fn();
  const created: HTMLCanvasElement[] = [];
  const deps: ModelRendererDeps = {
    loadThree: () => Promise.resolve(T),
    createRenderer: () => {
      if (options.failWebGl) throw new Error('no WebGL');
      const domElement = document.createElement('canvas');
      created.push(domElement);
      return {
        domElement,
        setPixelRatio: vi.fn(),
        setSize: vi.fn(),
        setClearColor: vi.fn(),
        render,
        dispose,
        forceContextLoss,
      } as unknown as ReturnType<ModelRendererDeps['createRenderer']>;
    },
    createCanvas: () => document.createElement('canvas'),
  };
  /** Fires `webglcontextlost` or `webglcontextrestored` on the latest renderer's canvas. */
  const contextEvent = (type: 'webglcontextlost' | 'webglcontextrestored') =>
    created.at(-1)?.dispatchEvent(new Event(type, { cancelable: true }));
  return { deps, render, dispose, forceContextLoss, created, contextEvent };
}
