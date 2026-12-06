export {
  SOLID_CUSTOM_TYPE,
  SOLID_DATA_VERSION,
  SOLID_KINDS,
  SOLID_LIMITS,
  SOLID_PROJECTIONS,
  SOLID_VIEWS,
  KINDS_WITHOUT_NET,
  SolidDataSchema,
  SolidShapeSchema,
  defaultSolidData,
  describeSolid,
  describeSolidShape,
} from './data';
export type { SolidData, SolidKind, SolidProjection, SolidShape, SolidView } from './data';
export {
  SOLIDS_PLUGIN_ID,
  createSolidElement,
  solidElementDefinition,
  solidsPlugin,
} from './element';
export type { NewSolidElement } from './element';
