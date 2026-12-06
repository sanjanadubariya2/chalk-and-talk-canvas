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
import { REASON_CANVAS } from '../catalogue/catalogue';
import { useFeatures } from '../features/features';
import { openSettingsWindow } from '../windows/open-window';
import { barClass } from './bar-class';
import { useBoardUi } from './board-ui-store';
import { coarseTarget } from './explain-unavailable';
import { MORE_BUTTON_ID, SIDEBAR_TOGGLE_ID } from './ids';
import { UnavailableButton, UnavailableIconButton } from './Unavailable';
import type { BoardLayout } from './use-board-layout';

type Side = 'top' | 'bottom';

/**
 * Top left: back to the boards, the board title and its save status. No board is loaded yet (the
 * boards API arrives with A1-T3 and A1-T4), so the title is neutral and the status says plainly
 * that nothing is saved.
 */
export function BoardIdentity() {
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
      <h1 className="min-w-0 truncate px-1.5 font-sans text-sm font-semibold">Untitled board</h1>
      <span className="mr-1 inline-flex shrink-0 items-center rounded-full bg-warning-subtle px-2 py-0.5 text-xs font-semibold text-warning">
        Not saved
        <span className="max-lg:sr-only">: saving isn’t available yet</span>
      </span>
    </header>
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
      <UnavailableIconButton
        label="Undo"
        reason={REASON_CANVAS}
        icon={<Icons.Undo2 />}
        tooltipSide={side}
      />
      <UnavailableIconButton
        label="Redo"
        reason={REASON_CANVAS}
        icon={<Icons.Redo2 />}
        tooltipSide={side}
      />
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
      <UnavailableButton
        label="Teach"
        variant="primary"
        icon={<Icons.MonitorPlay />}
        reason="Teach mode needs the board canvas, which isn’t connected yet."
        tooltipSide={side}
        {...(phone ? { text: null } : {})}
      />
      <MoreMenu side={side} />
    </div>
  );
}
