import type { ShellSlot } from '@cat/contracts';
import { useFeatures } from '../features/features';
import type { ShellSlotContribution, SidebarTab } from './registry';
import { useShellRegistry } from './shell-context';

/** Contributions to a slot that are enabled under the current feature flags. */
export function useSlot(slot: ShellSlot): readonly ShellSlotContribution[] {
  const registry = useShellRegistry();
  return registry.slot(slot, useFeatures().flags);
}

/** The fixed right-sidebar tabs (ADR-023) with their contributions, for the board screen (A1-T6). */
export function useSidebarTabs(): readonly SidebarTab[] {
  const registry = useShellRegistry();
  return registry.sidebarTabs(useFeatures().flags);
}
