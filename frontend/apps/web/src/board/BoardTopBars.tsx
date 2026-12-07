import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  Icons,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from '@cat/ui';
import { useId, useRef } from 'react';
import { Link } from 'react-router';
import { REASON_BOARD_NOT_OPEN, REASON_CANVAS } from '../catalogue/catalogue';
import { useFeatures } from '../features/features';
import { openSettingsWindow } from '../windows/open-window';
import { barClass } from './bar-class';
import { useBoardRuntime, useHistoryState, useSaveState } from './board-runtime';
import { useBoardUi } from './board-ui-store';
import { coarseTarget, unavailableClass } from './explain-unavailable';
import { MORE_BUTTON_ID, SIDEBAR_TOGGLE_ID, TEACH_BUTTON_ID } from './ids';
import { SaveStatus } from './SaveStatus';
import { UnavailableButton, UnavailableIconButton } from './Unavailable';
import type { BoardLayout } from './use-board-layout';

type Side = 'top' | 'bottom';

/**
 * Top left: back to the boards, the board title and its save status (ADR-020). The status comes
 * from the engine's autosave session; it says "Saved" only once the server has confirmed.
 */
export function BoardIdentity({ title }: { title: string }) {
  const { phase, runtime } = useBoardRuntime();
  const state = useSaveState(runtime);
  return (
    <header className={cn(barClass, 'flex min-w-0 items-center gap-1 p-1.5')}>
      <Link
        to="/boards"
        aria-label="Back to boards"
        className={cn(
          'inline-grid size-control shrink-0 place-items-center rounded-md text-text-muted hover:bg-hover hover:text-text [&_svg]:size-icon',
          coarseTarget,
        )}
      >
        <Icons.ArrowLeft aria-hidden />
      </Link>
      <h1 className="min-w-0 truncate px-1.5 font-sans text-sm font-semibold">{title}</h1>
      <SaveStatus
        phase={phase}
        state={state}
        localCopyWorks={runtime?.localCopyWorks ?? true}
        {...(runtime ? { onRetry: runtime.retrySave, onResolve: runtime.showConflict } : {})}
      />
    </header>
  );
}

/** Undo and redo for the open board; unavailable until it is open. */
function HistoryButtons({ side }: { side: Side }) {
  const { runtime } = useBoardRuntime();
  const { canUndo, canRedo } = useHistoryState(runtime);
  if (!runtime) {
    return (
      <>
        <UnavailableIconButton
          label="Undo"
          reason={REASON_BOARD_NOT_OPEN}
          icon={<Icons.Undo2 />}
          tooltipSide={side}
        />
        <UnavailableIconButton
          label="Redo"
          reason={REASON_BOARD_NOT_OPEN}
          icon={<Icons.Redo2 />}
          tooltipSide={side}
        />
      </>
    );
  }
  const { commands } = runtime.engine;
  return (
    <>
      <IconButton
        label="Undo"
        shortcut="Ctrl Z"
        icon={<Icons.Undo2 />}
        tooltipSide={side}
        className={cn(coarseTarget, unavailableClass)}
        aria-disabled={!canUndo}
        onClick={() => {
          if (canUndo) commands.undo();
        }}
      />
      <IconButton
        label="Redo"
        shortcut="Ctrl Shift Z"
        icon={<Icons.Redo2 />}
        tooltipSide={side}
        className={cn(coarseTarget, unavailableClass)}
        aria-disabled={!canRedo}
        onClick={() => {
          if (canRedo) commands.redo();
        }}
      />
    </>
  );
}

function ShareButton({ compact, side }: { compact: boolean; side: Side }) {
  const { flags } = useFeatures();
  const headingId = useId();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="secondary"
          icon={<Icons.Share2 />}
          aria-label={compact ? 'Share' : undefined}
          className={cn(coarseTarget, compact && 'w-control px-0')}
        >
          {compact ? null : 'Share'}
        </Button>
      </PopoverTrigger>
      <PopoverContent side={side} aria-labelledby={headingId} className="grid w-80 gap-2">
        <h2 id={headingId} className="font-sans text-sm font-semibold">
          Share
        </h2>
        {flags.sharing ? (
          <p className="text-text-muted">
            Share links aren’t available yet. No link is created, and nobody else can open this
            board.
          </p>
        ) : (
          <p className="text-text-muted">
            Sharing isn’t available on this server yet. No link is created, and nobody else can open
            this board.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MoreMenu({ side }: { side: Side }) {
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  // Things that take focus open once the menu has handed focus back to its trigger, so their own
  // focus return lands on the trigger rather than on a menu item that no longer exists.
  const afterClose = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          id={MORE_BUTTON_ID}
          label="More options"
          icon={<Icons.Ellipsis />}
          tooltipSide={side === 'top' ? 'top' : 'bottom'}
          className={coarseTarget}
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
        <DropdownMenuItem
          onSelect={() => {
            afterClose.current = () => setCommandBarOpen(true);
          }}
        >
          <Icons.Search />
          Find tools and actions
          <kbd className="ml-auto pl-4 font-sans text-xs text-text-subtle">Ctrl K</kbd>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => showSidebarTab('toolbox')}>
          <Icons.LayoutGrid />
          Toolbox
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            afterClose.current = () => openSettingsWindow(MORE_BUTTON_ID);
          }}
        >
          <Icons.Settings />
          Settings
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Starts Teach mode (A1-T14) once the board is open. */
function TeachButton({ phone, side }: { phone: boolean; side: Side }) {
  const { runtime } = useBoardRuntime();
  const setTeaching = useBoardUi((s) => s.setTeaching);
  if (!runtime) {
    return (
      <UnavailableButton
        label="Teach"
        variant="primary"
        icon={<Icons.MonitorPlay />}
        reason={REASON_BOARD_NOT_OPEN}
        tooltipSide={side}
        {...(phone ? { text: null } : {})}
      />
    );
  }
  return phone ? (
    <IconButton
      id={TEACH_BUTTON_ID}
      label="Teach"
      icon={<Icons.MonitorPlay />}
      tooltipSide={side}
      className={coarseTarget}
      onClick={() => setTeaching(true)}
    />
  ) : (
    <Button
      id={TEACH_BUTTON_ID}
      variant="primary"
      icon={<Icons.MonitorPlay />}
      className={coarseTarget}
      onClick={() => setTeaching(true)}
    >
      Teach
    </Button>
  );
}

/**
 * The board action bar: undo and redo, find, split screen, the microphone (only with the `speech`
 * flag, ADR-024), the sidebar toggle, Share, Teach and More. At the top on laptops and tablets;
 * at the bottom, within reach, at flat-panel density (master-product-definition §3.5).
 */
export function BoardActions({ layout }: { layout: BoardLayout }) {
  const { flags } = useFeatures();
  const setSidebarOpen = useBoardUi((s) => s.setSidebarOpen);
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const { phone, reach, sidebarOpen } = layout;
  const side: Side = reach ? 'top' : 'bottom';
  return (
    <div
      role="group"
      aria-label="Board actions"
      className={cn(barClass, 'flex max-w-full items-center gap-1 p-1.5')}
    >
      <HistoryButtons side={side} />
      <span aria-hidden className="mx-0.5 h-6 w-px shrink-0 bg-border" />
      {!phone && (
        <IconButton
          label="Find tools and actions"
          shortcut="Ctrl K"
          icon={<Icons.Search />}
          tooltipSide={side}
          className={coarseTarget}
          onClick={() => setCommandBarOpen(true)}
        />
      )}
      {!phone && (
        <UnavailableIconButton
          label="Split screen"
          reason={REASON_CANVAS}
          icon={<Icons.Columns2 />}
          tooltipSide={side}
        />
      )}
      {flags.speech && (
        <UnavailableIconButton
          label="Voice commands"
          reason="Voice commands aren’t available yet."
          icon={<Icons.Mic />}
          tooltipSide={side}
        />
      )}
      <IconButton
        id={SIDEBAR_TOGGLE_ID}
        label="Sidebar"
        pressed={sidebarOpen}
        icon={<Icons.PanelRightOpen />}
        tooltipSide={side}
        className={coarseTarget}
        onClick={() => setSidebarOpen(!sidebarOpen)}
      />
      <ShareButton compact={phone} side={side} />
      <TeachButton phone={phone} side={side} />
      <MoreMenu side={side} />
    </div>
  );
}
