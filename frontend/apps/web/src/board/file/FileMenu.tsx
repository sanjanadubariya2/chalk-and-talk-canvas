import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Icons,
  Spinner,
} from '@cat/ui';
import { useRef, type ChangeEvent } from 'react';
import { useAppT } from '../../i18n/use-app-t';
import { useBoardUi, type FileTask } from '../board-ui-store';
import { coarseTarget } from '../explain-unavailable';
import { FILE_MENU_BUTTON_ID } from '../ids';
import { UnavailableIconButton } from '../Unavailable';
import { useBoardFiles } from './use-board-files';

const BUSY: Record<
  FileTask,
  'file.busy.print' | 'file.busy.export' | 'file.busy.saveFile' | 'file.busy.openFile'
> = {
  print: 'file.busy.print',
  export: 'file.busy.export',
  'save-file': 'file.busy.saveFile',
  'open-file': 'file.busy.openFile',
};

/**
 * The board's File menu (A1-T14): print or save as PDF, export the page as PNG or SVG, and save
 * or open a board file (board-file-format.md). Available once the board is open.
 */
export function FileMenu({ title, side }: { title: string | undefined; side: 'top' | 'bottom' }) {
  const t = useAppT();
  const files = useBoardFiles(title);
  const open = useBoardUi((s) => s.fileMenuOpen);
  const setOpen = useBoardUi((s) => s.setFileMenuOpen);
  const task = useBoardUi((s) => s.fileTask);
  const input = useRef<HTMLInputElement>(null);
  // Things that open a dialog or picker wait until the menu has handed focus back.
  const afterClose = useRef<(() => void) | null>(null);

  if (!files.available) {
    return (
      <UnavailableIconButton
        label={t('file.menu')}
        reason={t('board.notOpen')}
        icon={<Icons.FileText />}
        tooltipSide={side}
      />
    );
  }

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    // Cleared so the same file can be chosen again.
    e.currentTarget.value = '';
    if (file) void files.openBoardFile(file);
  };

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <IconButton
            id={FILE_MENU_BUTTON_ID}
            label={t('file.menu')}
            icon={task ? <Spinner size="sm" label={null} /> : <Icons.FileText />}
            tooltipSide={side === 'top' ? 'top' : 'bottom'}
            className={coarseTarget}
            disabled={task !== null}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={side}
          onCloseAutoFocus={() => {
            const run = afterClose.current;
            afterClose.current = null;
            if (run) window.setTimeout(run, 0);
          }}
        >
          <DropdownMenuItem onSelect={() => void files.print()}>
            <Icons.Printer />
            {t('file.print')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void files.exportPicture('png')}>
            <Icons.FileImage />
            {t('file.exportPng')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void files.exportPicture('svg')}>
            <Icons.FileCode />
            {t('file.exportSvg')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void files.saveBoardFile(true)}>
            <Icons.Download />
            {t('file.save')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void files.saveBoardFile(false)}>
            <Icons.FileDown />
            {t('file.saveWithoutPictures')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              afterClose.current = () => input.current?.click();
            }}
          >
            <Icons.FolderOpen />
            {t('file.open')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        tabIndex={-1}
        aria-hidden
        onChange={onFile}
      />
      {task && (
        <span role="status" className="sr-only">
          {t(BUSY[task])}
        </span>
      )}
      <Dialog
        open={files.unresolved !== null}
        onOpenChange={(next) => {
          if (!next) files.dismissUnresolved();
        }}
        title={t('file.unresolved.title')}
        description={
          files.unresolved
            ? t('file.unresolved.body', {
                count: files.unresolved.count,
                title: files.unresolved.title,
              })
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={files.dismissUnresolved}>
              {t('file.unresolved.stay')}
            </Button>
            <Button variant="primary" onClick={files.openUnresolved}>
              {t('file.unresolved.open')}
            </Button>
          </>
        }
      />
    </>
  );
}
