import type { SidebarTabId } from '@cat/contracts';
import { Dialog, Icons, Input, THEME_PREFERENCES, cn, useTheme } from '@cat/ui';
import { useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  CATALOGUE,
  DOCK_TRAYS,
  GROUP_INFO,
  TRAY_INFO,
  type CatalogueEntry,
} from '../catalogue/catalogue';
import { entryIcon } from '../catalogue/icons';
import { searchCatalogue } from '../catalogue/query';
import { useCommandRegistry } from '../commands/command-context';
import { UNKNOWN_COMMAND } from '../commands/registry';
import { openSettingsWindow } from '../windows/open-window';
import { useBoardUi } from './board-ui-store';
import { StatusBadge } from './FeatureEntryItem';
import { SIDEBAR_TAB_DEFAULTS } from './sidebar-tabs';
import { useRunEntry } from './use-run-entry';

interface ShellCommand {
  kind: 'action';
  id: string;
  label: string;
  hint: string;
  run: () => void;
}
interface FeatureCommand {
  kind: 'feature';
  id: string;
  entry: CatalogueEntry;
}
type Command = ShellCommand | FeatureCommand;

const MAX_FEATURES = 40;
const THEME_LABEL = { light: 'Light', dark: 'Dark', auto: 'Auto' } as const;

function useShellCommands(sidebarOpen: boolean): ShellCommand[] {
  const openTrayAt = useBoardUi((s) => s.openTrayAt);
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  const setSidebarOpen = useBoardUi((s) => s.setSidebarOpen);
  const { setTheme } = useTheme();
  return [
    ...DOCK_TRAYS.map((tray) => ({
      kind: 'action' as const,
      id: `tray:${tray}`,
      label: `Open the ${TRAY_INFO[tray].label} tray`,
      hint: TRAY_INFO[tray].blurb,
      run: () => openTrayAt(tray),
    })),
    {
      kind: 'action',
      id: 'settings',
      label: 'Open settings',
      hint: 'Appearance, UI size, dock position and services',
      run: () => openSettingsWindow(),
    },
    ...THEME_PREFERENCES.map((theme) => ({
      kind: 'action' as const,
      id: `appearance:${theme}`,
      label: `Appearance: ${THEME_LABEL[theme]}`,
      hint: 'App appearance; page backgrounds keep their own surface',
      run: () => setTheme(theme),
    })),
    {
      kind: 'action',
      id: 'sidebar:toggle',
      label: sidebarOpen ? 'Hide the sidebar' : 'Show the sidebar',
      hint: 'Properties, Toolbox, Library and Copilot',
      run: () => setSidebarOpen(!sidebarOpen),
    },
    ...(Object.keys(SIDEBAR_TAB_DEFAULTS) as SidebarTabId[]).map((tab) => ({
      kind: 'action' as const,
      id: `sidebar:${tab}`,
      label: `Open the ${SIDEBAR_TAB_DEFAULTS[tab].label} tab`,
      hint: 'Sidebar',
      run: () => showSidebarTab(tab),
    })),
  ];
}

function matches(label: string, query: string): boolean {
  const text = label.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => text.includes(w));
}

function CommandBarBody({
  close,
  inputRef,
}: {
  close: (then?: () => void) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const sidebarOpen = useBoardUi((s) => s.sidebarOpen);
  const shell = useShellCommands(sidebarOpen ?? false);
  const runEntry = useRunEntry();
  const registry = useCommandRegistry();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [explained, setExplained] = useState<CatalogueEntry | null>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;

  const q = query.trim();
  // A typed phrase such as "search for volcanoes" or "play" and a YouTube link runs the intent it
  // names (CR-A1-7b). It is offered first; the search results follow.
  const interpretation = q ? registry.interpret(q) : null;
  const phrase: ShellCommand[] =
    interpretation?.kind === 'run'
      ? [
          {
            kind: 'action',
            id: `intent:${interpretation.intent.id}`,
            label: interpretation.intent.label,
            hint: `Run “${q}”`,
            run: () => registry.execute(q),
          },
        ]
      : [];
  const refusal =
    interpretation?.kind === 'refused' && interpretation.message !== UNKNOWN_COMMAND
      ? interpretation.message
      : null;
  const commands: Command[] = [
    ...phrase,
    ...shell.filter((c) => matches(`${c.label} ${c.hint}`, q)),
    ...(q
      ? searchCatalogue(q)
          .slice(0, MAX_FEATURES)
          .map((entry) => ({ kind: 'feature' as const, id: entry.id, entry }))
      : []),
  ];
  const current = Math.min(active, Math.max(0, commands.length - 1));

  function choose(command: Command | undefined) {
    if (!command) return;
    if (command.kind === 'action') {
      close(command.run);
    } else if (command.entry.status === 'available') {
      const { entry } = command;
      close(() => runEntry(entry));
    } else {
      setExplained(command.entry);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (commands.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + commands.length) % commands.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(commands[current]);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="relative">
        <Icons.Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
        />
        <Input
          ref={inputRef}
          role="combobox"
          aria-label="Search tools and actions"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          {...(commands.length > 0 ? { 'aria-activedescendant': optionId(current) } : {})}
          placeholder={`Search ${CATALOGUE.length} features and the board’s actions`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setExplained(null);
          }}
          onKeyDown={onKeyDown}
          className="pl-9 pointer-coarse:min-h-11"
        />
      </div>
      <div role="status" className="text-sm">
        {explained && (
          <p className="rounded-md bg-warning-subtle px-3 py-2 text-text">
            <strong className="font-semibold">
              {explained.label}:{' '}
              {explained.status === 'deferred' ? 'deferred' : 'not available yet'}.
            </strong>{' '}
            {explained.reason}
          </p>
        )}
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label="Results"
        className="grid max-h-[min(50dvh,420px)] gap-0.5 overflow-y-auto"
      >
        {commands.map((c, i) => {
          const Icon = c.kind === 'feature' ? entryIcon(c.entry) : Icons.CornerDownLeft;
          return (
            <li
              key={`${c.kind}:${c.id}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === current}
              onClick={() => choose(c)}
              onPointerMove={() => setActive(i)}
              className={cn(
                'flex min-h-control cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 pointer-coarse:min-h-11',
                i === current && 'bg-hover',
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0 text-text-muted" />
              <span className="grid min-w-0 flex-1">
                <span className="truncate font-medium">
                  {c.kind === 'feature' ? c.entry.label : c.label}
                </span>
                <span className="truncate text-xs text-text-muted">
                  {c.kind === 'feature' ? GROUP_INFO[c.entry.group].label : c.hint}
                </span>
              </span>
              {c.kind === 'feature' && <StatusBadge status={c.entry.status} />}
            </li>
          );
        })}
      </ul>
      {q && commands.length === 0 && (
        <p className="text-sm text-text-muted">{refusal ?? `Nothing matches “${q}”.`}</p>
      )}
    </div>
  );
}

/**
 * The command bar (Ctrl K or Cmd K, or the find button): typed search over the feature catalogue
 * and the board's shell actions, plus typed phrases from the command registry (A1-T10, for example
 * "search for volcanoes"). Choosing a feature that is not available explains why instead of
 * pretending. Voice is A1-T13.
 */
export function CommandBar() {
  const open = useBoardUi((s) => s.commandBarOpen);
  const setOpen = useBoardUi((s) => s.setCommandBarOpen);
  const input = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Find tools and actions"
      description="Type to search. Features that are not available yet say why."
      initialFocusRef={input}
    >
      <CommandBarBody
        inputRef={input}
        close={(then) => {
          setOpen(false);
          // Run after the dialog has returned focus, so what opens next can take it.
          if (then) window.setTimeout(then, 0);
        }}
      />
    </Dialog>
  );
}
