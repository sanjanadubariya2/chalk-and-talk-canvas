import { Button, EmptyState, Icons, Skeleton, useToast } from '@cat/ui';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  useCourseOutline,
  useCreateLesson,
  useCreateUnit,
  useDeleteLesson,
  useDeleteUnit,
  useRenameUnit,
  useReorderLessons,
  useReorderUnits,
  useUpdateCourse,
} from '../hooks';
import type { CourseOutline, LessonSummary, Unit } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { CourseFormDialog } from './CourseForm';
import { CurriculumGate } from './CurriculumGate';
import { errorMessage, isNotFound } from './messages';
import { ReorderList } from './ReorderList';
import { TextPromptDialog } from './TextPromptDialog';

/** `/courses/:courseId`: the outline editor for one course. */
export function CourseOutlinePage() {
  const { courseId = '' } = useParams();
  return (
    <CurriculumGate>
      <OutlineEditor key={courseId} courseId={courseId} />
    </CurriculumGate>
  );
}

type Dialogs =
  | { kind: 'edit-course' }
  | { kind: 'add-unit' }
  | { kind: 'rename-unit'; unit: Unit }
  | { kind: 'delete-unit'; unit: Unit }
  | { kind: 'add-lesson'; unit: Unit }
  | { kind: 'delete-lesson'; lesson: LessonSummary }
  | null;

const withLabel = <T extends { title: string }>(items: readonly T[]) =>
  items.map((item) => ({ ...item, label: item.title }));

function OutlineEditor({ courseId }: { courseId: string }) {
  const outline = useCourseOutline(courseId);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [announcement, setAnnouncement] = useState('');
  const toast = useToast();

  const updateCourse = useUpdateCourse(courseId);
  const createUnit = useCreateUnit(courseId);
  const renameUnit = useRenameUnit(courseId);
  const deleteUnit = useDeleteUnit(courseId);
  const createLesson = useCreateLesson(courseId);
  const deleteLesson = useDeleteLesson(courseId);
  const reorderUnits = useReorderUnits(courseId);
  const reorderLessons = useReorderLessons(courseId);

  const close = () => setDialog(null);
  const open = (next: NonNullable<Dialogs>) => {
    for (const m of [
      updateCourse,
      createUnit,
      renameUnit,
      deleteUnit,
      createLesson,
      deleteLesson,
    ]) {
      m.reset();
    }
    setDialog(next);
  };

  const reorderFailed = (what: string) => (error: unknown) => {
    setAnnouncement(`Could not move the ${what}. The previous order is back.`);
    toast({
      title: `Could not reorder ${what}s`,
      description: `${errorMessage(error)} The previous order is back.`,
      tone: 'danger',
    });
  };

  if (outline.status === 'pending') {
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-3 px-4 py-6 md:px-6" aria-busy="true">
        <span className="sr-only">Loading course</span>
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  }
  if (outline.status === 'error') {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
        <EmptyState
          icon={<Icons.TriangleAlert />}
          title={isNotFound(outline.error) ? 'Course not found' : 'The course could not be loaded'}
          description={errorMessage(outline.error)}
          action={
            isNotFound(outline.error) ? (
              <Link className="text-sm font-medium text-primary underline" to="/courses">
                Back to courses
              </Link>
            ) : (
              <Button variant="secondary" onClick={() => void outline.refetch()}>
                Try again
              </Button>
            )
          }
        />
      </div>
    );
  }

  const course: CourseOutline = outline.data;
  const units = withLabel(course.units);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <Link
        to="/courses"
        className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
      >
        <Icons.ArrowLeft aria-hidden className="size-4" /> Courses
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold break-words">{course.title}</h1>
          {(course.subject ?? course.gradeLevel) && (
            <p className="mt-1 text-sm text-text-muted">
              {[course.subject, course.gradeLevel].filter(Boolean).join(' · ')}
            </p>
          )}
          {course.description && (
            <p className="mt-2 max-w-prose whitespace-pre-line text-text-muted">
              {course.description}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            icon={<Icons.Pencil aria-hidden />}
            onClick={() => open({ kind: 'edit-course' })}
          >
            Edit course
          </Button>
          <Button icon={<Icons.Plus aria-hidden />} onClick={() => open({ kind: 'add-unit' })}>
            Add unit
          </Button>
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      {units.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={<Icons.ListTree />}
          title="No units yet"
          description="Add a unit, then add lessons to it."
        />
      ) : (
        <ReorderList
          className="mt-6"
          label="Units"
          noun="unit"
          items={units}
          onReorder={(unitIds, unit, index) => {
            setAnnouncement(
              `Moved unit ${unit.title} to position ${index + 1} of ${units.length}.`,
            );
            reorderUnits.mutate(unitIds, { onError: reorderFailed('unit') });
          }}
          renderItem={(unit) => (
            <section aria-labelledby={`unit-${unit.id}`} className="grid gap-3 p-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`unit-${unit.id}`} className="font-heading text-lg font-semibold">
                  {unit.title}
                </h2>
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Icons.Plus aria-hidden />}
                    aria-label={`Add lesson to ${unit.title}`}
                    onClick={() => open({ kind: 'add-lesson', unit })}
                  >
                    Add lesson
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Rename unit ${unit.title}`}
                    onClick={() => open({ kind: 'rename-unit', unit })}
                  >
                    Rename
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete unit ${unit.title}`}
                    onClick={() => open({ kind: 'delete-unit', unit })}
                  >
                    Delete
                  </Button>
                </div>
              </div>
              {unit.lessons.length === 0 ? (
                <p className="text-sm text-text-muted">No lessons in this unit yet.</p>
              ) : (
                <ReorderList
                  label={`Lessons in ${unit.title}`}
                  noun="lesson"
                  items={withLabel(unit.lessons)}
                  onReorder={(lessonIds, lesson, index) => {
                    setAnnouncement(
                      `Moved lesson ${lesson.title} to position ${index + 1} of ${unit.lessons.length}.`,
                    );
                    reorderLessons.mutate(
                      { unitId: unit.id, lessonIds },
                      { onError: reorderFailed('lesson') },
                    );
                  }}
                  renderItem={(lesson) => (
                    <LessonRow
                      lesson={lesson}
                      onDelete={() => open({ kind: 'delete-lesson', lesson })}
                    />
                  )}
                />
              )}
            </section>
          )}
        />
      )}

      <CourseFormDialog
        open={dialog?.kind === 'edit-course'}
        onOpenChange={(o) => !o && close()}
        title="Edit course"
        submitLabel="Save"
        initial={{
          title: course.title,
          description: course.description,
          subject: course.subject,
          gradeLevel: course.gradeLevel,
        }}
        pending={updateCourse.isPending}
        error={updateCourse.isError ? errorMessage(updateCourse.error) : null}
        onSubmit={(input) => updateCourse.mutate(input, { onSuccess: close })}
      />
      <TextPromptDialog
        open={dialog?.kind === 'add-unit'}
        onOpenChange={(o) => !o && close()}
        title="Add unit"
        label="Unit title"
        submitLabel="Add unit"
        pending={createUnit.isPending}
        error={createUnit.isError ? errorMessage(createUnit.error) : null}
        onSubmit={(title) => createUnit.mutate(title, { onSuccess: close })}
      />
      <TextPromptDialog
        open={dialog?.kind === 'rename-unit'}
        onOpenChange={(o) => !o && close()}
        title="Rename unit"
        label="Unit title"
        submitLabel="Save"
        initial={dialog?.kind === 'rename-unit' ? dialog.unit.title : ''}
        pending={renameUnit.isPending}
        error={renameUnit.isError ? errorMessage(renameUnit.error) : null}
        onSubmit={(title) => {
          if (dialog?.kind !== 'rename-unit') return;
          renameUnit.mutate({ unitId: dialog.unit.id, title }, { onSuccess: close });
        }}
      />
      <TextPromptDialog
        open={dialog?.kind === 'add-lesson'}
        onOpenChange={(o) => !o && close()}
        title={dialog?.kind === 'add-lesson' ? `Add lesson to ${dialog.unit.title}` : 'Add lesson'}
        label="Lesson title"
        submitLabel="Add lesson"
        pending={createLesson.isPending}
        error={createLesson.isError ? errorMessage(createLesson.error) : null}
        onSubmit={(title) => {
          if (dialog?.kind !== 'add-lesson') return;
          createLesson.mutate({ unitId: dialog.unit.id, title }, { onSuccess: close });
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete-unit'}
        onOpenChange={(o) => !o && close()}
        title="Delete unit?"
        description={
          dialog?.kind === 'delete-unit'
            ? `"${dialog.unit.title}" and its ${dialog.unit.lessons.length} lesson(s) will be deleted. Linked boards are kept.`
            : ''
        }
        confirmLabel="Delete unit"
        pending={deleteUnit.isPending}
        error={deleteUnit.isError ? errorMessage(deleteUnit.error) : null}
        onConfirm={() => {
          if (dialog?.kind !== 'delete-unit') return;
          deleteUnit.mutate(dialog.unit.id, { onSuccess: close });
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete-lesson'}
        onOpenChange={(o) => !o && close()}
        title="Delete lesson?"
        description={
          dialog?.kind === 'delete-lesson'
            ? `"${dialog.lesson.title}" will be deleted. A linked board is kept.`
            : ''
        }
        confirmLabel="Delete lesson"
        pending={deleteLesson.isPending}
        error={deleteLesson.isError ? errorMessage(deleteLesson.error) : null}
        onConfirm={() => {
          if (dialog?.kind !== 'delete-lesson') return;
          deleteLesson.mutate(dialog.lesson.id, { onSuccess: close });
        }}
      />
    </div>
  );
}

function LessonRow({ lesson, onDelete }: { lesson: LessonSummary; onDelete: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 p-1">
      <Link
        to={`/lessons/${encodeURIComponent(lesson.id)}`}
        className="min-w-0 flex-1 font-medium text-text underline-offset-2 hover:underline focus-visible:underline"
      >
        {lesson.title}
      </Link>
      {lesson.durationMinutes !== null && (
        <span className="text-sm text-text-muted">{lesson.durationMinutes} min</span>
      )}
      {lesson.boardId !== null && (
        <Link
          to={`/boards/${encodeURIComponent(lesson.boardId)}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
          aria-label={`Open board for ${lesson.title}`}
        >
          <Icons.Presentation aria-hidden className="size-4" /> Open board
        </Link>
      )}
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Delete lesson ${lesson.title}`}
        onClick={onDelete}
      >
        Delete
      </Button>
    </div>
  );
}
