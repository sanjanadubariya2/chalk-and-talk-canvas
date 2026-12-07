import { boardsQueryKey } from '@cat/api-client';
import { useToast } from '@cat/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import type { MessageId } from '../../i18n/catalogues';
import { useAppT } from '../../i18n/use-app-t';
import { useBoardRuntime } from '../board-runtime';
import { useBoardUi, type FileTask } from '../board-ui-store';
import type { OpenFileFailure } from '../canvas/board-files';
import { downloadBlob, fileBaseName } from './download';
import { printSheets } from './print-sheets';

const OPEN_FAILURE: Record<OpenFileFailure, MessageId> = {
  'too-large': 'file.open.tooLarge',
  'not-a-board-file': 'file.open.notBoardFile',
  'newer-version': 'file.open.notBoardFile',
  invalid: 'file.open.invalid',
  'too-many-assets': 'file.open.tooManyAssets',
  'not-saved': 'file.open.notSaved',
};

/** A board made from a file whose pictures didn't all come through (board-file-format §4.7). */
export interface UnresolvedImport {
  boardId: string;
  title: string;
  count: number;
}

/**
 * The File menu's actions (A1-T14): print or save as PDF, export the page as a picture, and save
 * or open a board file. The work runs in the canvas chunk (`BoardRuntime.files`); this reports
 * the outcome in plain words and downloads the result.
 */
export function useBoardFiles(title: string | undefined) {
  const { runtime } = useBoardRuntime();
  const toast = useToast();
  const t = useAppT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setFileTask = useBoardUi((s) => s.setFileTask);
  const [unresolved, setUnresolved] = useState<UnresolvedImport | null>(null);
  const base = fileBaseName(title);

  /** Runs one job with the busy status; a failure says so and changes nothing. */
  const run = useCallback(
    async (task: FileTask, failed: MessageId, job: () => Promise<void>) => {
      if (!runtime) {
        toast({ title: t('board.notOpen') });
        return;
      }
      setFileTask(task);
      try {
        await job();
      } catch {
        toast({ title: t(failed), description: t('file.failed.tryAgain'), tone: 'danger' });
      } finally {
        setFileTask(null);
      }
    },
    [runtime, toast, t, setFileTask],
  );

  const print = useCallback(
    () =>
      run('print', 'file.failed.print', async () => {
        if (runtime) await printSheets(await runtime.files.pagePngs());
      }),
    [run, runtime],
  );

  const exportPicture = useCallback(
    (format: 'png' | 'svg') =>
      run('export', 'file.failed.export', async () => {
        if (!runtime) return;
        const blob = await (format === 'png' ? runtime.files.pagePng() : runtime.files.pageSvg());
        const name = `${base}.${format}`;
        downloadBlob(blob, name);
        toast({
          title: t('file.exported.title'),
          description: t('file.downloaded', { name }),
          tone: 'success',
        });
      }),
    [run, runtime, base, toast, t],
  );

  const saveBoardFile = useCallback(
    (withAssets: boolean): Promise<void> =>
      run('save-file', 'file.failed.save', async () => {
        if (!runtime) return;
        const outcome = await runtime.files.boardFile({ title: title ?? '', withAssets });
        if (!outcome.ok) {
          toast({
            title: t('file.tooLarge.title'),
            description: t(
              outcome.reason === 'too-large' ? 'file.tooLarge.body' : 'file.tooMany.body',
            ),
            action: { label: t('file.tooLarge.action'), onClick: () => void saveBoardFile(false) },
            duration: 15_000,
          });
          return;
        }
        const name = `${base}.board.json`;
        downloadBlob(outcome.blob, name);
        toast({
          title: t('file.saved.title'),
          description:
            outcome.missing > 0
              ? t('file.saved.missing', { name, count: outcome.missing })
              : t('file.downloaded', { name }),
          tone: 'success',
        });
      }),
    [run, runtime, title, base, toast, t],
  );

  const openBoardFile = useCallback(
    (file: File) =>
      run('open-file', 'file.failed.open', async () => {
        if (!runtime) return;
        const outcome = await runtime.files.openBoardFile(file);
        if (!outcome.ok) {
          toast({
            title: t('file.failed.open'),
            description: t(OPEN_FAILURE[outcome.reason]),
            tone: 'danger',
          });
          return;
        }
        void queryClient.invalidateQueries({ queryKey: boardsQueryKey });
        if (outcome.unresolved > 0) {
          setUnresolved({
            boardId: outcome.boardId,
            title: outcome.title,
            count: outcome.unresolved,
          });
          return;
        }
        toast({
          title: t('file.opened.title'),
          description: t('file.opened.body', { title: outcome.title }),
          tone: 'success',
        });
        void navigate(`/boards/${outcome.boardId}`);
      }),
    [run, runtime, toast, t, queryClient, navigate],
  );

  return {
    available: runtime !== null,
    print,
    exportPicture,
    saveBoardFile,
    openBoardFile,
    unresolved,
    openUnresolved: () => {
      if (!unresolved) return;
      setUnresolved(null);
      void navigate(`/boards/${unresolved.boardId}`);
    },
    dismissUnresolved: () => setUnresolved(null),
  };
}
