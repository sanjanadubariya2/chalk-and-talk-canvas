import type { RouteContribution } from '@cat/contracts';
import type { ComponentType } from 'react';
import { CourseOutlinePage } from './ui/CourseOutlinePage';
import { CoursesPage } from './ui/CoursesPage';
import { LessonPage } from './ui/LessonPage';

/**
 * The curriculum routes for the shell to register (module-boundaries §3.2). Each page checks
 * `capabilities.features.curriculum` itself and shows "Not available yet" when it is off, because
 * the shell's feature flags have no `curriculum` key yet (CR-A5-9).
 */
export const curriculumRoutes: readonly RouteContribution<ComponentType>[] = [
  { id: 'curriculum/courses', path: '/courses', component: CoursesPage, requiresAuth: true },
  {
    id: 'curriculum/course',
    path: '/courses/:courseId',
    component: CourseOutlinePage,
    requiresAuth: true,
  },
  {
    id: 'curriculum/lesson',
    path: '/lessons/:lessonId',
    component: LessonPage,
    requiresAuth: true,
  },
];
