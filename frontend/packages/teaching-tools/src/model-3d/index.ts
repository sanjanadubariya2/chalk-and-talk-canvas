/**
 * `teaching-tools/model-3d` (A4-T4, ADR-022 Type 2): interactive 3D models built in code.
 * Three.js is loaded on first use only, in its own chunk.
 */
export {
  MODEL_3D_PLUGIN_ID,
  createModel3dElement,
  model3dElementDefinition,
  model3dPlugin,
  type NewModel3dElement,
} from './element';
export {
  CAMERA_LIMITS,
  DEFAULT_CAMERA,
  MODEL_3D_CUSTOM_TYPE,
  MODEL_3D_VERSION,
  Model3dDataSchema,
  defaultModel3dData,
  describeModel3d,
  type Model3dCamera,
  type Model3dData,
} from './data';
export { BUILTIN_MODELS, BUILTIN_MODEL_IDS, builtinModel, type ModelSpec } from './models';
export { closeLiveView, isLiveViewOpen } from './live-view';
