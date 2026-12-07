import type { SidebarSlotContribution } from '@cat/contracts';
import type { ComponentType } from 'react';
import { LibraryTab } from './LibraryTab';

/**
 * The curriculum package fills the right sidebar's fixed `library` tab (ADR-023,
 * module-boundaries §3.2). The shell registers this and provides a `LibraryHost` through
 * `LibraryHostContext` around the board screen. It carries no feature flag on purpose: each part
 * of the tab shows its own honest state when curriculum or PDF import is off on the server.
 */
export const librarySidebarContribution: SidebarSlotContribution<ComponentType> = {
  id: 'curriculum/library',
  slot: 'board.sidebar.right',
  tab: { id: 'library', label: 'Library', icon: 'BookOpen' },
  order: 0,
  component: LibraryTab,
};
