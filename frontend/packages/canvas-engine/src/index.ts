/**
 * @cat/canvas-engine public entry point.
 *
 * STATUS: pre-ADR-004 renderer-independent core. There is no renderer and no React binding
 * yet (A2-T2, gated). Document types are a package-local DRAFT mirror of the approved schema
 * until `@cat/contracts` ships them. Do not re-export them as a contract.
 */

// Model (draft mirror of schema v1; moves to @cat/contracts)
export type * from './model/types';
export { LIMITS } from './model/types';
export { validateDocument, validateElement, validatePage, formatIssues } from './model/validate';
export type { ValidationIssue, ValidationResult } from './model/validate';
export { serializeDocument, serializeElement, toJson } from './model/serialize';
export { createDocument, createPage } from './model/factories';
export { createUuidV7Generator, UUID_PATTERN } from './model/ids';
export type { IdGenerator, RandomFill } from './model/ids';

// Math and geometry
export * from './math/geometry';
export * from './geometry/element-geometry';
export * from './geometry/hit-test';
export { SpatialIndex } from './spatial/spatial-index';
export * from './ordering/fractional-order';

// Viewport
export * from './viewport/viewport';

// Store, history, commands
export { DocumentStore } from './store/document-store';
export type { PageKeys } from './store/page-keys';
export type { StoreListener } from './store/document-store';
export { applyPatches, emptyChangeSet, mergeChangeSets } from './store/patches';
export type { Patch, ChangeSet, ApplyResult } from './store/patches';
export { History } from './history/history';
export type { HistoryEntry, HistoryOptions } from './history/history';
export { EngineCommands, CommandError, checkInvariants } from './commands/commands';
export type { InvariantBase } from './commands/commands';
export type {
  ElementChanges,
  ElementUpdate,
  CommandOptions,
  LiveEdit,
  UnsettableField,
} from './commands/commands';
export {
  applyAssetMap,
  BoardFileError,
  boardFileAssetIds,
  embedAssetBytes,
  planImport,
  serializeBoardFile,
} from './board-file/board-file';
export type {
  AppliedImport,
  AssetToUpload,
  BoardFileErrorReason,
  BoardFileExportInput,
  ImportOptions,
  ImportPlan,
  UnresolvedAsset,
} from './board-file/board-file';
export { planVisibility } from './commands/visibility';
export type {
  VisibilityMapping,
  VisibilityPlan,
  VisibilityChange,
  VisibilityTarget,
} from './commands/visibility';
export { EngineCore } from './engine-core';
export type { EngineEnvironment } from './engine-core';

// Input
export * from './input/pointer';
export { InputRouter } from './input/input-router';
export type { RouterAction, TouchPolicy, InputRouterOptions } from './input/input-router';

// Selection
export { SelectionState, selectableIdFor, resolveLeaves } from './selection/selection';
export * from './selection/transform';

// Tools
export type { Tool, ToolContext, ToolPreview, ToolStyle, TextEditRequest } from './tools/tool';
export { DEFAULT_TOOL_STYLE } from './tools/tool';
export { PenTool, buildStrokeElements, strokeChunkCount } from './tools/pen-tool';
export { EraserTool } from './tools/eraser-tool';
export { ShapeTool, LineTool, dragBox, DEFAULT_SHAPE_SIZE } from './tools/shape-tool';
export {
  TextTool,
  commitTextEdit,
  editRichText,
  plainTextToRichText,
  richTextToPlainText,
  isRichTextEmpty,
} from './tools/text-tool';
export type { TextCommit } from './tools/text-tool';
export { SelectTool, SELECT_UI } from './tools/select-tool';
export { ToolController } from './tools/tool-controller';

// Pages
export * from './pages/page-navigation';

// Plugin API, core half (A2-T3, approved 2026-12-06; docs/modules/canvas-engine/plugin-api.md).
// Exported: what this release implements (§12).
export type {
  CustomElementModel,
  DataSchema,
  DataParseResult,
  DataIssue,
  ToolDefinition,
  PluginCatalog,
  ElementOperation,
  ApplyOperationsOptions,
  ApplyOperationsResult,
  RefMap,
  SnapProvider,
  SnapInfo,
} from './plugins/plugin-api';
export { SnapSession, snapPoint } from './tools/snapping';
export type { CustomStatus } from './plugins/custom-elements';

// Persistence (A2-T4, ADR-005, ADR-020). The adapter, error and state types are an engine-owned
// public interface, Approved 2026-12-06 (module-boundaries §3.2a). Browser pieces are in `./view`.
export {
  PersistenceError,
  toPersistenceError,
  ALWAYS_ONLINE,
  SYSTEM_CLOCK,
} from './persistence/types';
export type {
  PersistenceAdapter,
  LoadedDocument,
  SaveResult,
  PersistenceErrorKind,
  PersistenceErrorDetails,
  SaveStatus,
  SaveState,
  ConflictInfo,
  PersistenceEvent,
  RecoveryRecord,
  RecoveryStore,
  Connectivity,
  Clock,
} from './persistence/types';
export { migrateDocument, runMigrations } from './persistence/migrate';
export type { DocumentMigration, MigrationOutcome } from './persistence/migrate';
export { openBoard, OpenedBoard, sameContent } from './persistence/open-board';
export type { OpenBoardOptions, RecoveryOffer, SessionStart } from './persistence/open-board';
export {
  PersistenceSession,
  retryDelay,
  AUTOSAVE_DEBOUNCE_MS,
  AUTOSAVE_MAX_WAIT_MS,
  RECOVERY_THROTTLE_MS,
  DEFAULT_BACKOFF,
} from './persistence/persistence-session';
export type { PersistenceSessionOptions, BackoffOptions } from './persistence/persistence-session';
