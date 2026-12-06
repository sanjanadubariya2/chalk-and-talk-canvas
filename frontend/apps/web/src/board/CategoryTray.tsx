import { IconButton, Icons, Input, Tabs, TabsContent, TabsList, TabsTrigger, cn } from '@cat/ui';
import { useEffect, useId, useRef, useState } from 'react';
import {
  GROUP_INFO,
  TOOLS_TABS,
  TRAY_INFO,
  type CatalogueEntry,
  type DockTrayId,
  type ToolsTabId,
} from '../catalogue/catalogue';
import { TOOLS_TAB_ICON, TRAY_ICON } from '../catalogue/icons';
import { entriesInGroup, entriesInTray, isAvailable, searchCatalogue } from '../catalogue/query';
import { useBoardUi } from './board-ui-store';
import { coarseTarget } from './explain-unavailable';
import { FeatureEntryItem } from './FeatureEntryItem';
import { dockButtonId, trayPanelId } from './ids';
import type { DockSide } from './use-board-layout';
import { useRunEntry } from './use-run-entry';

const TOOL_GROUPS = TOOLS_TABS.map((t) => `tools/${t}` as const);

/**
 * A tray's entries. Available entries are listed first; the rest are folded under "Not available
 * yet", each with its reason, so nothing unfinished looks like it works. When nothing in the tray
 * is available the fold starts open, so the tray does not look empty; it stays collapsible.
 */
function TrayEntries({ entries, label }: { entries: CatalogueEntry[]; label: string }) {
  const run = useRunEntry();
  const available = entries.filter(isAvailable);
  const unavailable = entries.filter((e) => !isAvailable(e));
  return (
    <div className="grid gap-3">
      {available.length > 0 ? (
        <ul className="grid gap-2">
          {available.map((e) => (
            <FeatureEntryItem key={e.id} entry={e} onRun={run} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">
          Nothing in {label} works in this version yet. Each tool below says why.
        </p>
      )}
      {unavailable.length > 0 && (
        <details open={available.length === 0} className="group rounded-lg border border-border">
          <summary
            className={cn(
              'flex min-h-control cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-sm font-semibold hover:bg-hover [&::-webkit-details-marker]:hidden',
              coarseTarget,
            )}
          >
            <Icons.ChevronRight
              aria-hidden
              className="size-4 shrink-0 transition-transform group-open:rotate-90"
            />
            Not available yet ({unavailable.length})
          </summary>
          <ul className="grid gap-2 border-t border-border p-2">
            {unavailable.map((e) => (
              <FeatureEntryItem key={e.id} entry={e} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ToolsTrayBody() {
  const toolsTab = useBoardUi((s) => s.toolsTab);
  const setToolsTab = useBoardUi((s) => s.setToolsTab);
  const [query, setQuery] = useState('');
  const results = query.trim() ? searchCatalogue(query, { groups: TOOL_GROUPS }) : null;
  return (
    <div className="grid gap-3">
      <div className="relative">
        <Icons.Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
        />
        <Input
          type="search"
          aria-label="Search maths, geometry, science and geography"
          placeholder="Search maths, geometry, science and geography"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>
      {results ? (
        <section aria-label="Search results" className="grid gap-2">
          <p role="status" className="text-xs text-text-muted">
            {results.length === 0
              ? 'No tools match.'
              : `${results.length} ${results.length === 1 ? 'tool matches' : 'tools match'}.`}
          </p>
          <ul className="grid gap-2">
            {results.map((e) => (
              <FeatureEntryItem key={e.id} entry={e} showGroup />
            ))}
          </ul>
        </section>
      ) : (
        <Tabs value={toolsTab} onValueChange={(v) => setToolsTab(v as ToolsTabId)}>
          <TabsList aria-label="Subjects" className="grid grid-cols-4">
            {TOOLS_TABS.map((tab) => {
              const Icon = TOOLS_TAB_ICON[tab];
              return (
                <TabsTrigger
                  key={tab}
                  value={tab}
                  className="h-auto min-h-control flex-col justify-center gap-0.5 px-1 py-1 text-xs"
                >
                  <Icon aria-hidden />
                  {GROUP_INFO[`tools/${tab}`].label}
                </TabsTrigger>
              );
            })}
          </TabsList>
          {TOOLS_TABS.map((tab) => (
            <TabsContent key={tab} value={tab} className="grid gap-3 pt-3">
              <p className="text-xs text-text-muted">{GROUP_INFO[`tools/${tab}`].blurb}</p>
              <TrayEntries
                entries={entriesInGroup(`tools/${tab}`)}
                label={GROUP_INFO[`tools/${tab}`].label}
              />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}

/**
 * The panel beside the dock for one category (prototype screenshots 01, 02, 10). It takes focus
 * when it opens; Escape or the close button closes it and returns focus to its dock button.
 */
export function CategoryTray({ tray, side }: { tray: DockTrayId; side: DockSide }) {
  const closeTray = useBoardUi((s) => s.closeTray);
  const ref = useRef<HTMLElement>(null);
  const headingId = useId();
  const { label, blurb } = TRAY_INFO[tray];
  const Icon = TRAY_ICON[tray];
  const wide = tray === 'insert' || tray === 'tools';

  useEffect(() => {
    ref.current?.focus();
  }, [tray]);

  const close = () => {
    closeTray();
    document.getElementById(dockButtonId(tray))?.focus();
  };

  return (
    <section
      ref={ref}
      id={trayPanelId(tray)}
      aria-labelledby={headingId}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        }
      }}
      className={cn(
        'pointer-events-auto flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-md outline-none animate-in',
        side === 'bottom'
          ? 'max-h-[min(52dvh,520px)] w-[min(560px,calc(100vw-1.5rem))]'
          : cn(
              'max-h-full',
              wide
                ? 'w-[min(calc(380px*var(--cat-type-scale)),calc(100vw-8rem))]'
                : 'w-[min(calc(300px*var(--cat-type-scale)),calc(100vw-8rem))]',
            ),
      )}
    >
      <header className="flex min-h-[calc(var(--cat-control-h)+0.5rem)] shrink-0 items-center gap-2 border-b border-border pr-1.5 pl-3">
        <Icon aria-hidden className="size-4 shrink-0 text-primary-text" />
        <h2 id={headingId} className="shrink-0 font-sans text-sm font-semibold">
          {label}
        </h2>
        <span className="min-w-0 flex-1 truncate text-xs text-text-muted max-sm:hidden">
          {blurb}
        </span>
        <IconButton
          label={`Close ${label}`}
          icon={<Icons.X />}
          className={cn('ml-auto', coarseTarget)}
          onClick={close}
        />
      </header>
      <div className="min-h-0 overflow-x-hidden overflow-y-auto p-3">
        {tray === 'tools' ? (
          <ToolsTrayBody />
        ) : (
          <TrayEntries entries={entriesInTray(tray)} label={label} />
        )}
      </div>
    </section>
  );
}
