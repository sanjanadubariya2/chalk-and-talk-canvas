import { boxCenter, rotateAbout, type Box } from '../../math/geometry';
import { worldToScreen, type Viewport } from '../../viewport/viewport';

/**
 * CSS placement of a world layer (plugin-api.md §8): one `transform` per layer, no layout reads.
 * The layer element sits at the host's (0, 0) with `transform-origin: 0 0`.
 *
 * - `scale`: the element is `box.width × box.height` CSS pixels and the transform scales it with
 *   the zoom, so 1 CSS pixel inside is 1 world unit.
 * - `resize`: the element is sized in screen pixels (`box × zoom`) and the transform only places
 *   and rotates it, for crisp text and WebGL drawing buffers.
 *
 * `rotation` turns the box clockwise about its centre (schema §2), like elements.
 */
export interface LayerPlacement {
  /** CSS size of the element. */
  readonly width: number;
  readonly height: number;
  readonly transform: string;
  /** The unrotated box in screen pixels relative to the canvas, plus the rotation. */
  readonly screen: { x: number; y: number; width: number; height: number; rotation: number };
}

const fmt = (n: number): string => (Math.abs(n) < 1e-9 ? '0' : String(Math.round(n * 1e4) / 1e4));

export function layerPlacement(
  vp: Viewport,
  box: Box,
  rotation: number,
  sizing: 'scale' | 'resize',
): LayerPlacement {
  const z = vp.zoom;
  const origin = worldToScreen(vp, rotateAbout({ x: box.x, y: box.y }, boxCenter(box), rotation));
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const k = sizing === 'scale' ? z : 1;
  const transform = `matrix(${fmt(k * cos)}, ${fmt(k * sin)}, ${fmt(-k * sin)}, ${fmt(k * cos)}, ${fmt(origin.x)}, ${fmt(origin.y)})`;
  const centre = worldToScreen(vp, boxCenter(box));
  const width = box.width * z;
  const height = box.height * z;
  return {
    width: sizing === 'scale' ? box.width : width,
    height: sizing === 'scale' ? box.height : height,
    transform,
    screen: { x: centre.x - width / 2, y: centre.y - height / 2, width, height, rotation },
  };
}
