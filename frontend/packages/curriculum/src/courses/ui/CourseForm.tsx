import { Button, Dialog, Field, Input, TextArea } from '@cat/ui';
import { useId, useState, type FormEvent } from 'react';
import { CURRICULUM_LIMITS, type CourseInput } from '../types';

export interface CourseFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  initial?: CourseInput;
  pending: boolean;
  /** A failure message from the last attempt, shown in the dialog. */
  error: string | null;
  onSubmit: (input: CourseInput) => void;
}

const EMPTY: CourseInput = { title: '', description: '', subject: null, gradeLevel: null };

/** Create or edit a course. Limits are checked here too; the server validates again. */
export function CourseFormDialog(props: CourseFormDialogProps) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.title}
      description="A course groups units, and units group lessons."
    >
      {/* Remount per opening so the fields start from `initial` every time. */}
      {props.open && <CourseFormBody {...props} />}
    </Dialog>
  );
}

function CourseFormBody({
  initial = EMPTY,
  submitLabel,
  pending,
  error,
  onSubmit,
  onOpenChange,
}: CourseFormDialogProps) {
  const formId = useId();
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [subject, setSubject] = useState(initial.subject ?? '');
  const [gradeLevel, setGradeLevel] = useState(initial.gradeLevel ?? '');
  const [titleError, setTitleError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError('Enter a title.');
      return;
    }
    setTitleError(null);
    onSubmit({
      title: trimmed,
      description: description.trim(),
      subject: subject.trim() || null,
      gradeLevel: gradeLevel.trim() || null,
    });
  }

  return (
    <form id={formId} onSubmit={submit} className="grid gap-4" noValidate>
      <Field label="Title" required error={titleError ?? undefined}>
        {(p) => (
          <Input
            {...p}
            value={title}
            maxLength={CURRICULUM_LIMITS.titleMax}
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
      <Field label="Description">
        {(p) => (
          <TextArea
            {...p}
            value={description}
            maxLength={CURRICULUM_LIMITS.descriptionMax}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Subject" hint="For example Mathematics">
          {(p) => (
            <Input
              {...p}
              value={subject}
              maxLength={CURRICULUM_LIMITS.shortTextMax}
              onChange={(e) => setSubject(e.target.value)}
            />
          )}
        </Field>
        <Field label="Grade level" hint="For example Grade 7">
          {(p) => (
            <Input
              {...p}
              value={gradeLevel}
              maxLength={CURRICULUM_LIMITS.shortTextMax}
              onChange={(e) => setGradeLevel(e.target.value)}
            />
          )}
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
