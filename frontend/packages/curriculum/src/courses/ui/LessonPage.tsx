import { Button, EmptyState, Field, Icons, Input, Skeleton, TextArea, useToast } from '@cat/ui';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  useCreateLessonBoard,
  useDeleteLessonResource,
  useLesson,
  useLinkLessonBoard,
  useUpdateLesson,
} from '../hooks';
import { CURRICULUM_LIMITS, type Lesson, type LessonPatch, type LessonResource } from '../types';
import { BoardPickerDialog } from './BoardPickerDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { CurriculumGate } from './CurriculumGate';
import { errorMessage, isNotFound } from './messages';

/** `/lessons/:lessonId`: lesson details, its resources and its board. */
export function LessonPage() {
  const { lessonId = '' } = useParams();
  return (
    <CurriculumGate>
      <LessonView key={lessonId} lessonId={lessonId} />
    </CurriculumGate>
  );
}

function LessonView({ lessonId }: { lessonId: string }) {
  const lesson = useLesson(lessonId);

  if (lesson.status === 'pending') {
    return (
      <div className="mx-auto grid w-full max-w-3xl gap-3 px-4 py-6 md:px-6" aria-busy="true">
        <span className="sr-only">Loading lesson</span>
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (lesson.status === 'error') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6">
        <EmptyState
          icon={<Icons.TriangleAlert />}
          title={isNotFound(lesson.error) ? 'Lesson not found' : 'The lesson could not be loaded'}
          description={errorMessage(lesson.error)}
          action={
            isNotFound(lesson.error) ? (
              <Link className="text-sm font-medium text-primary underline" to="/courses">
                Back to courses
              </Link>
            ) : (
              <Button variant="secondary" onClick={() => void lesson.refetch()}>
                Try again
              </Button>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-6 md:px-6">
      <Link
        to="/courses"
        className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
      >
        <Icons.ArrowLeft aria-hidden className="size-4" /> Courses
      </Link>
      {/* Remount the form when the server copy changes under it (another tab, a save). */}
      <LessonDetailsForm key={lesson.dataUpdatedAt} lesson={lesson.data} />
      <LessonBoard lesson={lesson.data} />
      <LessonResources lesson={lesson.data} />
    </div>
  );
}

function parseDuration(text: string): number | null | 'invalid' {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  const value = Number(trimmed);
  return value >= 1 && value <= CURRICULUM_LIMITS.durationMaxMinutes ? value : 'invalid';
}

function LessonDetailsForm({ lesson }: { lesson: Lesson }) {
  const update = useUpdateLesson(lesson.id);
  const toast = useToast();
  const [title, setTitle] = useState(lesson.title);
  const [objectives, setObjectives] = useState(lesson.objectives);
  const [notes, setNotes] = useState(lesson.notes);
  const [duration, setDuration] = useState(lesson.durationMinutes?.toString() ?? '');
  const [errors, setErrors] = useState<{ title?: string; duration?: string }>({});

  const parsedDuration = parseDuration(duration);
  const patch: LessonPatch = {
    ...(title.trim() !== lesson.title ? { title: title.trim() } : {}),
    ...(objectives !== lesson.objectives ? { objectives } : {}),
    ...(notes !== lesson.notes ? { notes } : {}),
    ...(parsedDuration !== 'invalid' && parsedDuration !== lesson.durationMinutes
      ? { durationMinutes: parsedDuration }
      : {}),
  };
  const dirty = Object.keys(patch).length > 0 || parsedDuration === 'invalid';

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = {
      ...(title.trim() ? {} : { title: 'Enter a title.' }),
      ...(parsedDuration === 'invalid'
        ? { duration: `Enter whole minutes from 1 to ${CURRICULUM_LIMITS.durationMaxMinutes}.` }
        : {}),
    };
    setErrors(next);
    if (Object.keys(next).length > 0 || Object.keys(patch).length === 0) return;
    update.mutate(patch, { onSuccess: () => toast({ title: 'Lesson saved', tone: 'success' }) });
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate aria-labelledby="lesson-heading">
      <h1 id="lesson-heading" className="font-heading text-2xl font-bold break-words">
        {lesson.title}
      </h1>
      <Field label="Title" required error={errors.title}>
        {(p) => (
          <Input
            {...p}
            value={title}
            maxLength={CURRICULUM_LIMITS.titleMax}
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
      <Field label="Objectives" hint="What students should be able to do after the lesson.">
        {(p) => (
          <TextArea
            {...p}
            value={objectives}
            maxLength={CURRICULUM_LIMITS.longTextMax}
            onChange={(e) => setObjectives(e.target.value)}
          />
        )}
      </Field>
      <Field label="Notes">
        {(p) => (
          <TextArea
            {...p}
            value={notes}
            maxLength={CURRICULUM_LIMITS.longTextMax}
            onChange={(e) => setNotes(e.target.value)}
          />
        )}
      </Field>
      <Field label="Duration (minutes)" hint="Leave empty if not planned." error={errors.duration}>
        {(p) => (
          <Input
            {...p}
            className="max-w-40"
            inputMode="numeric"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        )}
      </Field>
      {update.isError && (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorMessage(update.error)}
        </p>
      )}
      <div>
        <Button type="submit" loading={update.isPending} disabled={!dirty}>
          Save lesson
        </Button>
      </div>
    </form>
  );
}

function LessonBoard({ lesson }: { lesson: Lesson }) {
  const create = useCreateLessonBoard(lesson.id);
  const link = useLinkLessonBoard(lesson.id);
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const failed = create.isError ? create.error : link.isError && !unlinking ? link.error : null;

  return (
    <section aria-labelledby="lesson-board" className="grid gap-3">
      <h2 id="lesson-board" className="font-heading text-lg font-semibold">
        Board
      </h2>
      {lesson.boardId !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/boards/${encodeURIComponent(lesson.boardId)}`}
            className="inline-flex h-control items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-on-primary"
          >
            <Icons.Presentation aria-hidden className="size-4" /> Open board
          </Link>
          <Button
            variant="secondary"
            onClick={() => {
              link.reset();
              setPicking(true);
            }}
          >
            Link a different board
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              link.reset();
              setUnlinking(true);
            }}
          >
            Unlink
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm text-text-muted">No board is linked to this lesson.</p>
          <Button
            icon={<Icons.Plus aria-hidden />}
            loading={create.isPending}
            onClick={() =>
              create.mutate(undefined, {
                onSuccess: (board) =>
                  toast({ title: `Created board "${board.title}"`, tone: 'success' }),
              })
            }
          >
            Create board for lesson
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              link.reset();
              setPicking(true);
            }}
          >
            Link an existing board
          </Button>
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorMessage(failed)}
        </p>
      )}
      <BoardPickerDialog
        open={picking}
        onOpenChange={setPicking}
        currentBoardId={lesson.boardId}
        pending={link.isPending}
        error={link.isError ? errorMessage(link.error) : null}
        onPick={(board) =>
          link.mutate(board.id, {
            onSuccess: () => {
              setPicking(false);
              toast({ title: `Linked "${board.title}"`, tone: 'success' });
            },
          })
        }
      />
      <ConfirmDialog
        open={unlinking}
        onOpenChange={setUnlinking}
        title="Unlink board?"
        description="The board is kept. It is only no longer linked to this lesson."
        confirmLabel="Unlink"
        pending={link.isPending}
        error={link.isError ? errorMessage(link.error) : null}
        onConfirm={() => link.mutate(null, { onSuccess: () => setUnlinking(false) })}
      />
    </section>
  );
}

function LessonResources({ lesson }: { lesson: Lesson }) {
  const remove = useDeleteLessonResource(lesson.id);
  const [removing, setRemoving] = useState<LessonResource | null>(null);

  return (
    <section aria-labelledby="lesson-resources" className="grid gap-3">
      <h2 id="lesson-resources" className="font-heading text-lg font-semibold">
        Resources
      </h2>
      {lesson.resources.length === 0 ? (
        <p className="text-sm text-text-muted">No resources are attached to this lesson.</p>
      ) : (
        <ul className="grid gap-2" aria-label="Resources">
          {lesson.resources.map((resource) => (
            <li
              key={resource.id}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised px-3 py-2"
            >
              <Icons.FileText aria-hidden className="size-4 shrink-0 text-text-subtle" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{resource.label}</p>
                <p className="truncate text-xs text-text-muted">
                  {resource.asset.originalFilename}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Remove ${resource.label}`}
                onClick={() => {
                  remove.reset();
                  setRemoving(resource);
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-text-muted">
        Adding resources is not available yet. It needs document upload, which comes with board
        import.
      </p>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove resource?"
        description={`"${removing?.label ?? ''}" is removed from this lesson. The uploaded file is kept.`}
        confirmLabel="Remove"
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : null}
        onConfirm={() => {
          if (removing) remove.mutate(removing.id, { onSuccess: () => setRemoving(null) });
        }}
      />
    </section>
  );
}
