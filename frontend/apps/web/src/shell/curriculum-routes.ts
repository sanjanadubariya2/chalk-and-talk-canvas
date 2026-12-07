import type { RouteContribution } from '@cat/contracts';
import type { ComponentType } from 'react';
import { CourseOutlineLazy, CoursesLazy, LessonLazy } from './CurriculumRoutePages';

/**
 * The curriculum routes (A5-T1, CR-A5-10), behind the `curriculum` flag (CR-A5-9). Ids, paths
 * and sign-in match `curriculumRoutes` from @cat/curriculum (checked by curriculum-wiring.test);
 * they are listed here so that registering them doesn't load the package.
 */
export const CURRICULUM_ROUTES: readonly RouteContribution<ComponentType>[] = [
  {
    id: 'curriculum/courses',
    path: '/courses',
    component: CoursesLazy,
    requiresAuth: true,
    featureFlag: 'curriculum',
  },
  {
    id: 'curriculum/course',
    path: '/courses/:courseId',
    component: CourseOutlineLazy,
    requiresAuth: true,
    featureFlag: 'curriculum',
  },
  {
    id: 'curriculum/lesson',
    path: '/lessons/:lessonId',
    component: LessonLazy,
    requiresAuth: true,
    featureFlag: 'curriculum',
  },
];
