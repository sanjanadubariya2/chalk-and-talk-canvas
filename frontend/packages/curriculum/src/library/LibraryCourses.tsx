/**
 * The Library tab's curriculum browser: the teacher's own courses, their units and lessons, with
 * links to each lesson and its board. Read-only here; editing stays on the `/courses` pages.
 */
import { Button, EmptyState, Icons, Skeleton, Spinner } from '@cat/ui';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import {
  COURSE_PAGE_SIZE,
  useCourseOutline,
  useCourses,
  useCurriculumAvailability,
} from '../courses/hooks';
import { errorMessage } from '../courses/ui/messages';
import type { Course } from '../courses/types';

const linkClass = 'text-text underline-offset-2 hover:underline focus-visible:underline';

export function LibraryCourses() {
  const availability = useCurriculumAvailability();
  if (availability === 'checking') {
    return (
      <div className="flex justify-center py-6">
        <Spinner label="Checking what this server offers" />
      </div>
    );
  }
  if (availability !== 'available') {
    return (
      <EmptyState
        tone="unavailable"
        icon={<Icons.BookOpen />}
        title="Not available yet"
        description={
          availability === 'unavailable'
            ? 'Courses, units and lessons are not available on this server yet.'
            : 'The server could not be reached, so your courses cannot be shown. Try again later.'
        }
      />
    );
  }
  return <CourseList />;
}

function CourseList() {
  const [page, setPage] = useState(0);
  const courses = useCourses(page);

  if (courses.status === 'pending') {
    return (
      <div className="grid gap-2" aria-busy="true">
        <span className="sr-only">Loading courses</span>
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
      </div>
    );
  }
  if (courses.status === 'error') {
    return (
      <EmptyState
        icon={<Icons.TriangleAlert />}
        title="Courses could not be loaded"
        description={errorMessage(courses.error)}
        action={
          <Button variant="secondary" size="sm" onClick={() => void courses.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (courses.data.items.length === 0) {
    return (
      <EmptyState
        icon={<Icons.BookOpen />}
        title="No courses yet"
        description={
          <>
            Create courses, units and lessons on the{' '}
            <Link to="/courses" className={linkClass}>
              Courses
            </Link>{' '}
            page. They appear here while you teach.
          </>
        }
      />
    );
  }

  const pages = Math.max(1, Math.ceil(courses.data.totalItems / COURSE_PAGE_SIZE));
  return (
    <div className="grid gap-2">
      <ul className="grid gap-1.5" aria-label="Your courses">
        {courses.data.items.map((course) => (
          <CourseItem key={course.id} course={course} />
        ))}
      </ul>
      {pages > 1 && (
        <nav className="flex items-center justify-between gap-2" aria-label="Course pages">
          <Button
            variant="ghost"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </Button>
          <span className="text-xs text-text-muted">
            Page {page + 1} of {pages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={page + 1 >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </nav>
      )}
      <Link to="/courses" className={`${linkClass} text-sm text-text-muted`}>
        Manage courses
      </Link>
    </div>
  );
}

function CourseItem({ course }: { course: Course }) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <li className="rounded-md border border-border bg-surface-raised">
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md p-2 text-left text-sm font-medium"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <Icons.ChevronDown aria-hidden /> : <Icons.ChevronRight aria-hidden />}
        <span className="min-w-0 flex-1 truncate">{course.title}</span>
        <span className="text-xs font-normal text-text-muted">
          {course.unitCount === 1 ? '1 unit' : `${course.unitCount} units`}
        </span>
      </button>
      {open && (
        <div id={regionId} className="border-t border-border p-2">
          <CourseOutlineTree courseId={course.id} />
        </div>
      )}
    </li>
  );
}

function CourseOutlineTree({ courseId }: { courseId: string }) {
  const outline = useCourseOutline(courseId);
  if (outline.status === 'pending') {
    return <Spinner label="Loading units and lessons" />;
  }
  if (outline.status === 'error') {
    return (
      <p className="text-sm text-text-muted" role="alert">
        {errorMessage(outline.error)}
      </p>
    );
  }
  if (outline.data.units.length === 0) {
    return (
      <p className="text-sm text-text-muted">
        This course has no units yet.{' '}
        <Link to={`/courses/${encodeURIComponent(courseId)}`} className={linkClass}>
          Open the course
        </Link>
      </p>
    );
  }
  return (
    <ul className="grid gap-2" aria-label={`Units in ${outline.data.title}`}>
      {outline.data.units.map((unit) => (
        <li key={unit.id}>
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            {unit.title}
          </p>
          {unit.lessons.length === 0 ? (
            <p className="text-sm text-text-muted">No lessons yet.</p>
          ) : (
            <ul className="mt-1 grid gap-1" aria-label={`Lessons in ${unit.title}`}>
              {unit.lessons.map((lesson) => (
                <li key={lesson.id} className="flex items-center gap-2 text-sm">
                  <Link
                    to={`/lessons/${encodeURIComponent(lesson.id)}`}
                    className={`${linkClass} min-w-0 flex-1 truncate`}
                  >
                    {lesson.title}
                  </Link>
                  {lesson.boardId ? (
                    <Link
                      to={`/boards/${encodeURIComponent(lesson.boardId)}`}
                      className={`${linkClass} text-xs text-primary`}
                      aria-label={`Open board for ${lesson.title}`}
                    >
                      Open board
                    </Link>
                  ) : (
                    <span className="text-xs text-text-muted">No board</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
