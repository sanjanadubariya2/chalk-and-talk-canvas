/**
 * @cat/curriculum: public entry point. Other packages import only from here.
 *
 * A5-T0 foundations (catalogue, PDF, annotations, import) and the A5-T1 courses, units and
 * lessons UI, which talks to the server through @cat/api-client. See README.md.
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
