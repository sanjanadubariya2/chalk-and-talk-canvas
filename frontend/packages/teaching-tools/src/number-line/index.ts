/** Number line (CR-004): the pure engine and the `teaching-tools/number-line` canvas plugin. */
export * from './number-line';
export {
  NUMBER_LINE_CUSTOM_TYPE,
  NUMBER_LINE_CUSTOM_VERSION,
  NUMBER_LINE_LIMITS,
  NumberLineDataSchema,
  defaultNumberLineData,
  numberLineConfigFromData,
  validateNumberLineData,
  type NumberLineElementData,
  type NumberLineJumpData,
} from './element-data';
export {
  NUMBER_LINE_PLUGIN_ID,
  createNumberLineElement,
  describeNumberLine,
  numberLineElementDefinition,
  numberLinePlugin,
  type NewNumberLineElement,
} from './element';
export { NUMBER_LINE_COLOURS } from './editor';
