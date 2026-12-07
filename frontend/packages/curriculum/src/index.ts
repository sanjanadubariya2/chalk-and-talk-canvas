/**
 * @cat/curriculum: public entry point. Other packages import only from here.
 *
 * A5-T0 foundations (catalogue, PDF, annotations, import), the A5-T3 `curriculum/pdf-page`
 * element and PDF import batch, and the A5-T1 courses, units and lessons UI, which talks to the
 * server through @cat/api-client. The package builds insert batches but never applies them: the
 * shell does (A1-T4). See README.md.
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

// Canvas elements and imports (A5-T3, A5-T2). The shell applies the insert batches (A1-T4).
// The PDF plugin is registered only when `capabilities.features.pdfImport` is true; the backend
// keeps it false until the upload UI exists.
export {
  buildInsertBatch,
  DocumentImportError,
  type DocumentImportErrorCode,
  type ElementDraft,
  type InsertOperation,
  type InsertTarget,
} from './canvas/insertBatch';
export * from './canvas/pdfPageData';
export {
  createBrowserPdfRasteriser,
  DEFAULT_PDF_CACHE_BYTES,
  PdfPageRasteriser,
  type PageBitmap,
  type PageLookup,
  type PageRequest,
  type PdfPageFailure,
  type PdfRasteriserOptions,
} from './canvas/pdfRasteriser';
export {
  createDocumentsPlugin,
  createPdfPageDefinition,
  DOCUMENTS_PLUGIN_ID,
} from './canvas/pdfPagePlugin';
export * from './canvas/pdfImport';
export * from './canvas/imageImport';

// Courses, units and lessons (A5-T1): API, query hooks, pages and route contributions
export * from './courses/types';
export * from './courses/api';
export * from './courses/order';
export * from './courses/hooks';
export { CoursesPage } from './courses/ui/CoursesPage';
export { CourseOutlinePage } from './courses/ui/CourseOutlinePage';
export { LessonPage } from './courses/ui/LessonPage';
export { CurriculumGate } from './courses/ui/CurriculumGate';
export { curriculumRoutes } from './courses/routes';

// Importing files into an open board (A5-T2, A5-T3): the real uploader and the board import call
export * from './board/assetUploader';
export * from './board/boardImport';
export * from './board/assetSource';

// The right sidebar's Library tab: the teacher's courses, the PDF reader and notebook search
export * from './library/libraryHost';
export { readPageSelection, togglePage, type PageSelectionState } from './library/pageSelection';
export { LibraryTab, NotebookSearch } from './library/LibraryTab';
export { LibraryCourses } from './library/LibraryCourses';
export { PdfReaderPanel } from './library/PdfReaderPanel';
export { librarySidebarContribution } from './library/contribution';
