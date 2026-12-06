/**
 * @cat/curriculum: public entry point. Other packages import only from here.
 *
 * Status: A5-T0 foundations. This is logic only: no UI, no canvas insertion and
 * no network calls. See README.md.
 */

// Catalogue: structures, sources, validation
export * from './catalogue/jurisdiction';
export * from './catalogue/india';
export * from './catalogue/sources';
export * from './catalogue/schema';
export * from './catalogue/catalogue';
export * from './catalogue/isbn';

// Catalogue: filtering, library navigation, book and chapter navigation
export * from './catalogue/filter';
export * from './catalogue/library';
export * from './catalogue/book';

// PDF reader foundations
export * from './pdf/loader';
export * from './pdf/pageRange';
export * from './pdf/layout';
export * from './pdf/renderCache';
export * from './pdf/readerNavigation';

// Highlights, notes and bookmarks
export * from './annotations/model';
export {
  addBookmark,
  addHighlight,
  addNote,
  annotationCountsByPage,
  annotationsOnPage,
  AnnotationValidationError,
  clampRect,
  defaultAnnotationEnv,
  emptyAnnotationSet,
  isPageBookmarked,
  mergeLineRects,
  nextBookmarkPage,
  previousBookmarkPage,
  removeAnnotation,
  sortedBookmarks,
  toggleBookmark,
  updateAnnotation,
  type AnnotationEnv,
  type AnnotationPatch,
  type AnnotationSet,
} from './annotations/operations';
export * from './annotations/repository';

// Document import interface
export * from './import/fileType';
export * from './import/importer';
export * from './import/imageDimensions';

// Canvas inserts for imported documents (A5-T2). The shell applies the batch (A1-T4).
export {
  buildInsertBatch,
  DocumentImportError,
  type DocumentImportErrorCode,
  type ElementDraft,
  type InsertOperation,
  type InsertTarget,
} from './canvas/insertBatch';
export * from './canvas/imageImport';
