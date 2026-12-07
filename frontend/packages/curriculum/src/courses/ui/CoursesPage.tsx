import { Button, EmptyState, Icons, Skeleton, useToast } from '@cat/ui';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { COURSE_PAGE_SIZE, useCourses, useCreateCourse, useDeleteCourse } from '../hooks';
import type { Course } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { CourseFormDialog } from './CourseForm';
import { CurriculumGate } from './CurriculumGate';
import { errorMessage } from './messages';

/** `/courses`: the teacher's courses, newest first as the server orders them. */
export function CoursesPage() {
  return (
    <CurriculumGate>
      <CourseList />
    </CurriculumGate>
  );
}

function CourseList() {
  const [page, setPage] = useState(0);
  const courses = useCourses(page);
  const create = useCreateCourse();
  const remove = useDeleteCourse();
  const navigate = useNavigate();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Course | null>(null);

  const total = courses.data?.totalItems ?? 0;
  const pages = Math.max(1, Math.ceil(total / COURSE_PAGE_SIZE));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold">Courses</h1>
          <p className="mt-1 text-text-muted">Organise lessons into courses and units.</p>
        </div>
        <Button
          icon={<Icons.Plus aria-hidden />}
          onClick={() => {
            create.reset();
            setCreating(true);
          }}
        >
          New course
        </Button>
      </div>

      {courses.status === 'pending' && (
        <div className="mt-6 grid gap-3" aria-busy="true" aria-label="Loading courses">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}
      {courses.status === 'error' && (
        <EmptyState
          className="mt-6"
          icon={<Icons.TriangleAlert />}
          title="Courses could not be loaded"
          description={errorMessage(courses.error)}
          action={
            <Button variant="secondary" onClick={() => void courses.refetch()}>
              Try again
            </Button>
          }
        />
      )}
      {courses.status === 'success' && courses.data.items.length === 0 && (
        <EmptyState
          className="mt-6"
          icon={<Icons.BookOpen />}
          title="No courses yet"
          description="Create a course, then add units and lessons to it."
        />
      )}
      {courses.status === 'success' && courses.data.items.length > 0 && (
        <ul className="mt-6 grid gap-3" aria-label="Courses">
          {courses.data.items.map((course) => (
            <li
              key={course.id}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised p-4"
            >
              <div className="min-w-0 flex-1">
                <Link
                  to={`/courses/${encodeURIComponent(course.id)}`}
                  className="font-medium text-text underline-offset-2 hover:underline focus-visible:underline"
                >
                  {course.title}
                </Link>
                <p className="mt-0.5 text-sm text-text-muted">
                  {[
                    course.subject,
                    course.gradeLevel,
                    course.unitCount === 1 ? '1 unit' : `${course.unitCount} units`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon={<Icons.Trash2 aria-hidden />}
                aria-label={`Delete ${course.title}`}
                onClick={() => {
                  remove.reset();
                  setDeleting(course);
                }}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-end gap-2" aria-label="Course pages">
          <Button
            variant="secondary"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </Button>
          <span className="text-sm text-text-muted">
            Page {page + 1} of {pages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page + 1 >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </nav>
      )}

      <CourseFormDialog
        open={creating}
        onOpenChange={setCreating}
        title="New course"
        submitLabel="Create course"
        pending={create.isPending}
        error={create.isError ? errorMessage(create.error) : null}
        onSubmit={(input) =>
          create.mutate(input, {
            onSuccess: (course) => {
              setCreating(false);
              void navigate(`/courses/${encodeURIComponent(course.id)}`);
            },
          })
        }
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete course?"
        description={`"${deleting?.title ?? ''}" and all of its units and lessons will be deleted. Linked boards are kept.`}
        confirmLabel="Delete course"
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : null}
        onConfirm={() => {
          if (!deleting) return;
          const title = deleting.title;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
              toast({ title: `Deleted "${title}"`, tone: 'success' });
              // The last item on a later page: step back so the list is not empty.
              if (page > 0 && courses.data?.items.length === 1) setPage(page - 1);
            },
          });
        }}
      />
    </div>
  );
}
