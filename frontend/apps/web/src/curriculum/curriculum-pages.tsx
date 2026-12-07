import { CourseOutlinePage, CoursesPage, CurriculumApiContext, LessonPage } from '@cat/curriculum';
import type { ReactNode } from 'react';
import { useApiClient } from '../api/api-client-context';

/**
 * The curriculum pages, loaded only when a curriculum route opens (CR-A5-10). `@cat/curriculum`
 * stays out of the shell's initial JavaScript (A1-T4 budget, 250 kB gzip): only this chunk imports
 * it. The pages talk to the server through the shell's API client, so curriculum requests share the
 * 401 redirect and the CSRF handling.
 */
function ShellClient({ children }: { children: ReactNode }) {
  return <CurriculumApiContext value={useApiClient()}>{children}</CurriculumApiContext>;
}

export function CoursesRoute() {
  return (
    <ShellClient>
      <CoursesPage />
    </ShellClient>
  );
}

export function CourseOutlineRoute() {
  return (
    <ShellClient>
      <CourseOutlinePage />
    </ShellClient>
  );
}

export function LessonRoute() {
  return (
    <ShellClient>
      <LessonPage />
    </ShellClient>
  );
}
