/**
 * @cat/contracts: shared contracts (owner: Lead Architect). Changes need a `contract-change` PR.
 * Canvas document schema v1: docs/architecture/canvas-document-schema.md.
 */
export type { Vec2 } from './geometry';

export { LIMITS } from './canvas/limits';
export { DEFAULT_PAGE_BACKGROUND, WORLD_UNITS_PER_CM } from './canvas/defaults';
export {
  ARROW_HEADS,
  BACKGROUND_PATTERNS,
  CANVAS_SCHEMA_VERSION,
  CUSTOM_TYPE,
  DASHES,
  FONT_FAMILIES,
  HEX_COLOR,
  MEASURE_UNITS,
  SHAPE_KINDS,
  CanvasDocumentSchema,
  CustomElementSchema,
  ElementSchema,
  GroupElementSchema,
  HexColorSchema,
  IdSchema,
  ImageElementSchema,
  LineElementSchema,
  LineMeasureSchema,
  PageBackgroundSchema,
  PageSchema,
  RichTextSchema,
  ShapeElementSchema,
  StrokeElementSchema,
  StrokeStyleSchema,
  TextElementSchema,
} from './canvas/schema';
export {
  canvasInvariantIssues,
  parseCanvasDocument,
  type CanvasIssue,
  type CanvasParseResult,
} from './canvas/invariants';
export { toCanvasJsonSchema } from './canvas/json-schema';
export {
  BOARD_FILE_EXTENSION,
  BOARD_FILE_FORMAT,
  BOARD_FILE_LIMITS,
  BOARD_FILE_MEDIA_TYPE,
  BOARD_FILE_VERSION,
  BoardFileSchema,
  EmbeddedAssetSchema,
  parseBoardFile,
  type BoardFileEnvelope,
  type BoardFileParseResult,
  type EmbeddedAsset,
} from './canvas/board-file';
export type * from './canvas/types';
export {
  FEATURE_FLAGS,
  SHELL_SLOTS,
  SIDEBAR_TABS,
  isFeatureFlag,
  isShellSlot,
  isSidebarTabId,
  type FeatureFlag,
  type OtherSlotContribution,
  type RouteContribution,
  type ShellSlot,
  type SidebarSlotContribution,
  type SidebarTabId,
  type SidebarTabRef,
  type SlotContribution,
} from './shell/extension-points';
