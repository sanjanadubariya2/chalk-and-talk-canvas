import type { SidebarTabId } from '@cat/contracts';
import {
  EmptyState,
  IconButton,
  Icons,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
} from '@cat/ui';
import type { CSSProperties } from 'react';
import { useFeatures } from '../features/features';
import { useSidebarTabs } from '../shell/use-slot';
import { barClass } from './bar-class';
import { useBoardUi } from './board-ui-store';
import { coarseTarget } from './explain-unavailable';
import { SIDEBAR_TOGGLE_ID } from './ids';
import { SIDEBAR_TAB_DEFAULTS, iconNamed } from './sidebar-tabs';
import { ToolboxSearch } from './ToolboxSearch';
import type { BoardLayout } from './use-board-layout';

function CopilotUnavailable() {
  const { status, flags } = useFeatures();
  if (status === 'loading') {
    return (
      <div className="grid place-items-center p-8">
        <Spinner label="Checking whether the Copilot is available" />
      </div>
    );
  }
  if (!flags.ai) {
    return (
      <EmptyState
        tone="unavailable"
        icon={<Icons.Sparkles />}
        title="The Copilot isn’t available on this server"
        description={
          status === 'error'
            ? 'Server features could not be checked, so the Copilot is off. Nothing is sent anywhere.'
            : 'No AI service is connected to this server, so the Copilot is off. Nothing is sent anywhere.'
        }
      />
    );
  }
  return (
    <EmptyState
      tone="unavailable"
      icon={<Icons.Sparkles />}
      title="Not available yet"
      description="The AI service is on, but the Copilot panel isn’t available yet."
    />
  );
}

/** What an unfilled tab shows: an honest state, never sample content. */
function TabFallback({ tab }: { tab: SidebarTabId }) {
  switch (tab) {
    case 'properties':
      return (
        <EmptyState
          tone="unavailable"
          icon={<Icons.SlidersHorizontal />}
          title="Not available yet"
          description="Select something on the page to change it. Needs the board canvas, which isn’t connected yet."
        />
      );
    case 'toolbox':
      return <ToolboxSearch />;
    case 'library':
      return (
        <EmptyState
          tone="unavailable"
          icon={<Icons.BookOpen />}
          title="Not available yet"
          description="Your courses, units and lessons will appear here. They aren’t available yet."
        />
      );
    case 'copilot':
      return <CopilotUnavailable />;
  }
}

/**
 * The right sidebar with the fixed tabs Properties, Toolbox, Library and Copilot, in the
 * prototype's order (ADR-023). A tab shows its contribution when a package fills it. Beside the
 * canvas on wide screens, over it on tablets, a bottom sheet on phones; at flat-panel density it
 * starts lower, within reach (master-product-definition §3.5).
 */
export function BoardSidebar({ layout }: { layout: BoardLayout }) {
  const tabs = useSidebarTabs();
  const tab = useBoardUi((s) => s.sidebarTab);
  const setTab = useBoardUi((s) => s.setSidebarTab);
  const setSidebarOpen = useBoardUi((s) => s.setSidebarOpen);
  if (!layout.sidebarOpen) return null;

  const close = () => {
    setSidebarOpen(false);
    document.getElementById(SIDEBAR_TOGGLE_ID)?.focus();
  };

  const body = (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as SidebarTabId)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 items-stretch gap-1 pr-1.5 shadow-[inset_0_-1px_0_var(--cat-border)]">
        <TabsList aria-label="Sidebar tabs" className="min-w-0 flex-1 gap-0">
          {tabs.map(({ id, contribution }) => {
            const fallback = SIDEBAR_TAB_DEFAULTS[id];
            const label = contribution?.tab.label ?? fallback.label;
            const Icon = (contribution && iconNamed(contribution.tab.icon)) ?? fallback.icon;
            return (
              <TabsTrigger
                key={id}
                value={id}
                aria-label={label}
                className={cn('min-w-0 flex-1 justify-center px-1.5', coarseTarget)}
              >
                <Icon aria-hidden />
                <span className="truncate">{label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
        <IconButton
          label="Close sidebar"
          icon={<Icons.PanelRightClose />}
          className={cn('self-center', coarseTarget)}
          onClick={close}
        />
      </div>
      {tabs.map(({ id, contribution }) => {
        const Content = contribution?.component;
        return (
          <TabsContent key={id} value={id} className="min-h-0 flex-1 overflow-y-auto">
            {Content ? <Content /> : <TabFallback tab={id} />}
          </TabsContent>
        );
      })}
    </Tabs>
  );

  if (layout.phone) {
    return (
      <>
        <div aria-hidden className="absolute inset-0 z-30 bg-overlay" onClick={close} />
        <aside
          aria-label="Sidebar"
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
          }}
          className="absolute inset-x-0 bottom-0 z-30 flex h-[min(80dvh,720px)] flex-col overflow-hidden rounded-t-xl border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-lg"
        >
          {body}
        </aside>
      </>
    );
  }

  const edge = layout.dockSide === 'right' ? 'left' : 'right';
  const style: CSSProperties = {
    [edge]: '0.75rem',
    bottom: '0.75rem',
    top: layout.reach ? '28%' : '0.75rem',
    width: 'min(var(--cat-sidebar-w), calc(100vw - 6rem))',
  };
  return (
    <aside
      aria-label="Sidebar"
      style={style}
      className={cn(
        barClass,
        'absolute z-30 flex flex-col overflow-hidden',
        !layout.sidebarDocked && 'shadow-lg',
      )}
    >
      {body}
    </aside>
  );
}
