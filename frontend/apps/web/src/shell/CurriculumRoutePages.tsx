import { Spinner } from '@cat/ui';
import { lazy, Suspense } from 'react';
import { useAppT } from '../i18n/use-app-t';

// Suspense wrappers for the curriculum routes (curriculum-routes.ts). The pages and
// @cat/curriculum load on first visit, not with the shell (A1-T4 budget).
const pages = () => import('../curriculum/curriculum-pages');
const Courses = lazy(() => pages().then((m) => ({ default: m.CoursesRoute })));
const CourseOutline = lazy(() => pages().then((m) => ({ default: m.CourseOutlineRoute })));
const Lesson = lazy(() => pages().then((m) => ({ default: m.LessonRoute })));

function Loading() {
  const t = useAppT();
  return (
    <div className="grid min-h-48 place-items-center">
      <Spinner label={t('curriculum.loading')} />
    </div>
  );
}

export function CoursesLazy() {
  return (
    <Suspense fallback={<Loading />}>
      <Courses />
    </Suspense>
  );
}

export function CourseOutlineLazy() {
  return (
    <Suspense fallback={<Loading />}>
      <CourseOutline />
    </Suspense>
  );
}

export function LessonLazy() {
  return (
    <Suspense fallback={<Loading />}>
      <Lesson />
    </Suspense>
  );
}
