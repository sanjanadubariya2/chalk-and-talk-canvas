import { Button, Dialog, Field, Input } from '@cat/ui';
import { useState, type FormEvent } from 'react';
import { CURRICULUM_LIMITS } from '../types';

export interface TextPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  label: string;
  submitLabel: string;
  initial?: string;
  pending: boolean;
  error: string | null;
  onSubmit: (value: string) => void;
}

/** Asks for one title, for example a new unit or lesson, or a rename. */
export function TextPromptDialog(props: TextPromptDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} title={props.title} size="sm">
      {props.open && <PromptBody {...props} />}
    </Dialog>
  );
}

function PromptBody({
  label,
  submitLabel,
  initial = '',
  pending,
  error,
  onSubmit,
  onOpenChange,
}: TextPromptDialogProps) {
  const [value, setValue] = useState(initial);
  const [empty, setEmpty] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    setEmpty(!trimmed);
    if (trimmed) onSubmit(trimmed);
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field label={label} required error={empty ? 'Enter a title.' : undefined}>
        {(p) => (
          <Input
            {...p}
            value={value}
            maxLength={CURRICULUM_LIMITS.titleMax}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
      </Field>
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
