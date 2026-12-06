// THROWAWAY spike code (A2-T1). Minimal adapters with the same capabilities on both libraries.
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import Konva from 'konva';
import type { Camera, StrokeData, TextureData } from './scene';

export interface BenchRenderer {
  readonly name: string;
  init(container: HTMLElement, width: number, height: number): Promise<void>;
  addTextures(textures: TextureData[]): void;
  addStrokes(strokes: StrokeData[]): void;
  addText(text: string, x: number, y: number, fontSize: number): void;
  setCamera(c: Camera): void;
  /** Replace the live (in-progress) stroke outline. */
  setLiveStroke(outline: number[] | null): void;
  /** Render synchronously. */
  render(): void;
  info(): Record<string, unknown>;
}

export class PixiBench implements BenchRenderer {
  readonly name = 'pixi';
  private app = new Application();
  private world: Container;
  private live: Graphics | null = null;

  /** renderGroup: Pixi v8 render group, so the camera transform is applied on the GPU without re-batching children. */
  constructor(readonly renderGroup: boolean) {
    this.world = new Container({ isRenderGroup: renderGroup });
  }

  async init(container: HTMLElement, width: number, height: number) {
    await this.app.init({
      width,
      height,
      antialias: true,
      background: '#F8FAFC',
      preference: 'webgl',
      resolution: window.devicePixelRatio,
      autoDensity: true,
      autoStart: false,
    });
    this.app.ticker.stop();
    container.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
  }

  addTextures(textures: TextureData[]) {
    for (const t of textures) {
      const s = new Sprite(Texture.from(t.canvas));
      s.position.set(t.x, t.y);
      s.width = t.width;
      s.height = t.height;
      this.world.addChild(s);
    }
  }

  addStrokes(strokes: StrokeData[]) {
    for (const s of strokes) this.world.addChild(new Graphics().poly(s.outline).fill({ color: s.color }));
  }

  addText(text: string, x: number, y: number, fontSize: number) {
    const t = new Text({ text, style: { fontFamily: 'Arial', fontSize, fill: 0x111111 } });
    t.position.set(x, y);
    this.world.addChild(t);
  }

  setCamera(c: Camera) {
    this.world.scale.set(c.zoom);
    this.world.position.set(-c.x * c.zoom, -c.y * c.zoom);
  }

  setLiveStroke(outline: number[] | null) {
    if (this.live) {
      this.live.destroy();
      this.live = null;
    }
    if (outline && outline.length >= 6) {
      this.live = new Graphics().poly(outline).fill({ color: 0xd62828 });
      this.world.addChild(this.live);
    }
  }

  render() {
    this.app.renderer.render(this.app.stage);
  }

  info() {
    const gl = (this.app.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    return { rendererType: this.app.renderer.name, renderGroup: this.renderGroup, webgl: gl ? glInfo(gl) : null };
  }
}

export class KonvaBench implements BenchRenderer {
  readonly name = 'konva';
  private stage!: Konva.Stage;
  private layer!: Konva.Layer;
  /** Live ink on its own layer, the documented Konva best practice. */
  private inkLayer!: Konva.Layer;
  private live: Konva.Line | null = null;
  private dirtyScene = true;

  async init(container: HTMLElement, width: number, height: number) {
    const div = document.createElement('div');
    container.appendChild(div);
    this.stage = new Konva.Stage({ container: div, width, height });
    this.layer = new Konva.Layer({ listening: false });
    this.inkLayer = new Konva.Layer({ listening: false });
    this.stage.add(this.layer, this.inkLayer);
    div.style.background = '#F8FAFC';
  }

  addTextures(textures: TextureData[]) {
    for (const t of textures) {
      this.layer.add(new Konva.Image({ image: t.canvas, x: t.x, y: t.y, width: t.width, height: t.height, listening: false, perfectDrawEnabled: false }));
    }
  }

  addStrokes(strokes: StrokeData[]) {
    for (const s of strokes) {
      this.layer.add(
        new Konva.Line({ points: s.outline, closed: true, fill: s.css, strokeEnabled: false, listening: false, perfectDrawEnabled: false, shadowForStrokeEnabled: false }),
      );
    }
  }

  addText(text: string, x: number, y: number, fontSize: number) {
    this.layer.add(new Konva.Text({ text, x, y, fontSize, fontFamily: 'Arial', fill: '#111111', listening: false }));
  }

  setCamera(c: Camera) {
    for (const l of [this.layer, this.inkLayer]) {
      l.scale({ x: c.zoom, y: c.zoom });
      l.position({ x: -c.x * c.zoom, y: -c.y * c.zoom });
    }
    this.dirtyScene = true;
  }

  setLiveStroke(outline: number[] | null) {
    if (!outline || outline.length < 6) {
      this.live?.destroy();
      this.live = null;
      return;
    }
    if (!this.live) {
      this.live = new Konva.Line({ points: outline, closed: true, fill: '#D62828', strokeEnabled: false, listening: false, perfectDrawEnabled: false });
      this.inkLayer.add(this.live);
    } else {
      this.live.points(outline);
    }
  }

  render() {
    if (this.dirtyScene) {
      this.layer.draw();
      this.dirtyScene = false;
    }
    this.inkLayer.draw();
  }

  info() {
    return { rendererType: 'canvas2d', pixelRatio: Konva.pixelRatio };
  }
}

export function glInfo(gl: WebGLRenderingContext) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  };
}
