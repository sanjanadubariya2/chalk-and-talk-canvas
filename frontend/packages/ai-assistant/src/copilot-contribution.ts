import type { SidebarSlotContribution } from '@cat/contracts';
import type { ComponentType } from 'react';
import { CopilotTab } from './ui/CopilotTab';

/**
 * The Copilot fills the right sidebar's fixed `copilot` tab (ADR-023, module-boundaries §3.2).
 * The shell registers this and provides a `CopilotHost` through `CopilotHostContext` around the
 * board screen. It carries no feature flag on purpose: with `features.ai` off, the tab shows its
 * own honest "not configured" state and still lists stored conversations so that they can be
 * deleted (CR-A6-6).
 */
export const copilotSidebarContribution: SidebarSlotContribution<ComponentType> = {
  id: 'ai-assistant/copilot',
  slot: 'board.sidebar.right',
  tab: { id: 'copilot', label: 'Copilot', icon: 'Sparkles' },
  order: 0,
  component: CopilotTab,
};
