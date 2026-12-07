import { CAMERA_LIMITS, DEFAULT_CAMERA, type Model3dCamera } from './data';

/**
 * Orbit camera maths (A4-T4), pure. The camera looks at the origin from `distance` bounding radii
 * away. Yaw turns it round the vertical axis (positive: the model turns to the left on screen);
 * pitch tilts it up (positive: looking down on the model).
 */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The closest the viewer zooms in, in bounding radii: just outside the model. */
export const MIN_VIEW_DISTANCE = 1.2;

/** Yaw wrapped into [-180, 180]; pitch and distance clamped to the schema's limits. */
export function normalizeCamera(c: Model3dCamera): Model3dCamera {
  let yaw = ((((c.yaw + 180) % 360) + 360) % 360) - 180;
  if (yaw === -180 && c.yaw > 0) yaw = 180;
  return {
    yaw: Math.round(yaw * 100) / 100,
    pitch: Math.round(clamp(c.pitch, CAMERA_LIMITS.minPitch, CAMERA_LIMITS.maxPitch) * 100) / 100,
    distance:
      Math.round(
        clamp(
          c.distance,
          Math.max(CAMERA_LIMITS.minDistance, MIN_VIEW_DISTANCE),
          CAMERA_LIMITS.maxDistance,
        ) * 100,
      ) / 100,
  };
}

/** Camera position for a model of bounding radius `radius`, as [x, y, z] (y up). */
export function cameraPosition(c: Model3dCamera, radius: number): [number, number, number] {
  const yaw = (c.yaw * Math.PI) / 180;
  const pitch = (c.pitch * Math.PI) / 180;
  const d = c.distance * radius;
  return [
    d * Math.cos(pitch) * Math.sin(yaw),
    d * Math.sin(pitch),
    d * Math.cos(pitch) * Math.cos(yaw),
  ];
}

/** Degrees per CSS pixel of drag. */
export const DRAG_DEGREES_PER_PX = 0.4;

/** A drag of (dx, dy) CSS pixels from the camera at gesture start. */
export function dragCamera(start: Model3dCamera, dx: number, dy: number): Model3dCamera {
  return normalizeCamera({
    ...start,
    yaw: start.yaw - dx * DRAG_DEGREES_PER_PX,
    pitch: start.pitch + dy * DRAG_DEGREES_PER_PX,
  });
}

/** A wheel or pinch zoom: `factor` > 1 moves away. */
export function zoomCamera(c: Model3dCamera, factor: number): Model3dCamera {
  return normalizeCamera({ ...c, distance: c.distance * factor });
}

/**
 * Keyboard alternative to every gesture (WCAG 2.5.1): arrows turn by 15°, `+` and `−` zoom,
 * Home resets. Returns null for other keys.
 */
export function keyCamera(c: Model3dCamera, key: string): Model3dCamera | null {
  switch (key) {
    case 'ArrowLeft':
      return normalizeCamera({ ...c, yaw: c.yaw + 15 });
    case 'ArrowRight':
      return normalizeCamera({ ...c, yaw: c.yaw - 15 });
    case 'ArrowUp':
      return normalizeCamera({ ...c, pitch: c.pitch + 15 });
    case 'ArrowDown':
      return normalizeCamera({ ...c, pitch: c.pitch - 15 });
    case '+':
    case '=':
      return zoomCamera(c, 1 / 1.25);
    case '-':
    case '_':
      return zoomCamera(c, 1.25);
    case 'Home':
      return { ...DEFAULT_CAMERA };
    default:
      return null;
  }
}

/** "turned 30° left, tilted 15° down, at 3 times its size away". */
export function describeCamera(c: Model3dCamera): string {
  const turn =
    Math.round(c.yaw) === 0
      ? 'facing front'
      : `turned ${Math.abs(Math.round(c.yaw))}° ${c.yaw > 0 ? 'left' : 'right'}`;
  const tilt =
    Math.round(c.pitch) === 0
      ? 'level'
      : `tilted ${Math.abs(Math.round(c.pitch))}° ${c.pitch > 0 ? 'down' : 'up'}`;
  return `${turn}, ${tilt}, distance ${c.distance}`;
}
