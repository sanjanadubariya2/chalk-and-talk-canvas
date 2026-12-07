import { z } from 'zod';
import { BUILTIN_MODEL_IDS, builtinModel } from './models';

/** `teaching-tools/model-3d` (A4-T4, ADR-022 Type 2), approved in schema §4.7 (PR #76). */
export const MODEL_3D_CUSTOM_TYPE = 'teaching-tools/model-3d';
export const MODEL_3D_VERSION = 1;

export const CAMERA_LIMITS = {
  minYaw: -180,
  maxYaw: 180,
  minPitch: -89,
  maxPitch: 89,
  /** In multiples of the model's bounding radius (proposal: 0.5 to 10). */
  minDistance: 0.5,
  maxDistance: 10,
} as const;

const finite = z.number().refine(Number.isFinite, 'must be a finite number');

/**
 * Version 1 data. Built-in models only: `source: 'asset'` (an uploaded GLB) needs a separate
 * approval and is rejected. No URL is ever stored.
 */
export const Model3dDataSchema = z.strictObject({
  model: z.strictObject({
    source: z.literal('builtin'),
    id: z.string().refine((id) => builtinModel(id) !== undefined, 'unknown built-in model'),
  }),
  camera: z.strictObject({
    yaw: finite.min(CAMERA_LIMITS.minYaw).max(CAMERA_LIMITS.maxYaw),
    pitch: finite.min(CAMERA_LIMITS.minPitch).max(CAMERA_LIMITS.maxPitch),
    distance: finite.min(CAMERA_LIMITS.minDistance).max(CAMERA_LIMITS.maxDistance),
  }),
  background: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .nullable(),
  autoRotate: z.boolean(),
});

export type Model3dData = z.infer<typeof Model3dDataSchema>;
export type Model3dCamera = Model3dData['camera'];

export const DEFAULT_CAMERA: Model3dCamera = { yaw: 30, pitch: 20, distance: 3 };

export function defaultModel3dData(id: string): Model3dData {
  if (!BUILTIN_MODEL_IDS.includes(id)) throw new RangeError(`unknown built-in model ${id}`);
  return {
    model: { source: 'builtin', id },
    camera: { ...DEFAULT_CAMERA },
    background: null,
    autoRotate: false,
  };
}

/** "3D model: methane, 1 carbon atom bonded to 4 hydrogen atoms, arranged as a tetrahedron". */
export function describeModel3d(data: Model3dData): string {
  const spec = builtinModel(data.model.id);
  return spec ? `3D model: ${spec.name}, ${spec.detail}` : '3D model';
}
