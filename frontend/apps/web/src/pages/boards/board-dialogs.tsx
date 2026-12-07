import { BOARD_TITLE_MAX, type BoardSummary } from '@cat/api-client';
import { Button, Dialog, Field, Input } from '@cat/ui';
import { useState, type FormEvent } from 'react';
import { useAppT } from '../../i18n/use-app-t';
import { checkBoardTitle } from './board-title';
import { describeBoardsError } from './describe-boards-error';

/** Create or rename: one title field. */
export function BoardTitleDialog({
  open,
  onClose,
  title,
  submitLabel,
  initialValue,
  pending,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  submitLabel: string;
  initialValue: string;
  pending: boolean;
  error: unknown;
  onSubmit: (title: string) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={title}
      size="sm"
    >
      {open && (
        <TitleForm
          initialValue={initialValue}
          submitLabel={submitLabel}
          pending={pending}
          error={error}
          onCancel={onClose}
          onSubmit={onSubmit}
        />
      )}
    </Dialog>
  );
}

function TitleForm({
  initialValue,
  submitLabel,
  pending,
  error,
  onCancel,
  onSubmit,
}: {
  initialValue: string;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onCancel: () => void;
  onSubmit: (title: string) => void;
}) {
  const t = useAppT();
  const [value, setValue] = useState(initialValue);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const checked = checkBoardTitle(value, t);
    if ('problem' in checked) {
      setProblem(checked.problem);
      return;
    }
    setProblem(null);
    onSubmit(checked.title);
  };
  const shown = problem ?? (error ? describeBoardsError(error, t) : null);
  return (
    <form noValidate onSubmit={submit} className="grid gap-5">
      <Field label={t('boards.titleField')} required {...(shown ? { error: shown } : {})}>
        {(p) => (
          <Input
            {...p}
            value={value}
            maxLength={BOARD_TITLE_MAX}
            autoComplete="off"
            onChange={(e) => setValue(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
          {t('boards.cancel')}
        </Button>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Delete, with confirmation. */
export function ConfirmDeleteDialog({
  board,
  onClose,
  pending,
  error,
  onConfirm,
}: {
  board: BoardSummary | null;
  onClose: () => void;
  pending: boolean;
  error: unknown;
  onConfirm: (board: BoardSummary) => void;
}) {
  const t = useAppT();
  return (
    <Dialog
      open={board !== null}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={
        board
          ? t('boards.deleteDialog.title', { title: board.title })
          : t('boards.deleteDialog.titleUnknown')
      }
      description={t('boards.deleteDialog.body')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            {t('boards.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() => {
              if (board) onConfirm(board);
            }}
          >
            {t('boards.deleteDialog.confirm')}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {describeBoardsError(error, t)}
        </p>
      ) : null}
    </Dialog>
  );
}
