import {
  SIDEBAR_TABS,
  isFeatureFlag,
  isShellSlot,
  isSidebarTabId,
  type FeatureFlag,
  type RouteContribution,
  type ShellSlot,
  type SidebarSlotContribution,
  type SidebarTabId,
  type SlotContribution,
} from '@cat/contracts';
import type { ComponentType } from 'react';

/** The shell narrows the framework-neutral contracts (module-boundaries §3.2) to React components. */
export type ShellComponent = ComponentType;
export type ShellRoute = RouteContribution<ShellComponent>;
export type ShellSlotContribution = SlotContribution<ShellComponent>;
export type ShellSidebarContribution = SidebarSlotContribution<ShellComponent>;

export type FeatureFlags = Readonly<Record<FeatureFlag, boolean>>;

/**
 * Where a route renders: inside the app layout (top bar and navigation), or full screen with its
 * own chrome, like the board workspace. Shell-side only; the contract stays framework-neutral.
 */
export type RouteLayout = 'app' | 'full-screen';
export type RegisteredRoute = ShellRoute & { layout: RouteLayout };

export interface SidebarTab {
  id: SidebarTabId;
  /** The contribution filling this tab, or null when none is registered or its flag is off. */
  contribution: ShellSidebarContribution | null;
}

export interface ShellRegistry {
  registerRoute(route: ShellRoute, options?: { layout?: RouteLayout }): void;
  registerSlot(contribution: ShellSlotContribution): void;
  /** Every registered route, in registration order. Flags are applied when a route renders. */
  routes(): readonly RegisteredRoute[];
  /** Contributions to one slot whose flag is on, by ascending `order`, then `id`. */
  slot(slot: ShellSlot, flags: FeatureFlags): readonly ShellSlotContribution[];
  /** The fixed right-sidebar tabs (ADR-023), in prototype order, with their contributions. */
  sidebarTabs(flags: FeatureFlags): readonly SidebarTab[];
}

export class RegistryError extends Error {
  override readonly name = 'RegistryError';
}

const PATH = /^\/(?!\/)[^\s?#]*$/;

/**
 * Route and slot contribution registry. Contributions are checked when they are registered, so a
 * misconfigured package fails at start-up (and in its tests) instead of rendering wrongly.
 */
export function createShellRegistry(): ShellRegistry {
  const routes: RegisteredRoute[] = [];
  const slots: ShellSlotContribution[] = [];
  const ids = new Set<string>();

  function claimId(kind: string, id: string): void {
    if (!id.trim()) throw new RegistryError(`A ${kind} contribution needs a non-empty id`);
    if (ids.has(id)) throw new RegistryError(`Duplicate contribution id "${id}"`);
    ids.add(id);
  }

  function checkFlag(id: string, flag: string | undefined): void {
    if (flag !== undefined && !isFeatureFlag(flag)) {
      throw new RegistryError(`"${id}" names an unknown feature flag "${flag}"`);
    }
  }

  return {
    registerRoute(route, options) {
      if (!PATH.test(route.path) || route.path === '/') {
        throw new RegistryError(
          `Route "${route.id}" needs an absolute path below "/", got "${route.path}"`,
        );
      }
      if (routes.some((r) => r.path === route.path)) {
        throw new RegistryError(`Route path "${route.path}" is already registered`);
      }
      checkFlag(route.id, route.featureFlag);
      claimId('route', route.id);
      routes.push({ ...route, layout: options?.layout ?? 'app' });
    },

    registerSlot(contribution) {
      const { id, slot } = contribution;
      if (!isShellSlot(slot)) throw new RegistryError(`"${id}" targets an unknown slot "${slot}"`);
      if (!Number.isFinite(contribution.order)) {
        throw new RegistryError(`"${id}" needs a finite order`);
      }
      checkFlag(id, contribution.featureFlag);
      if (contribution.slot === 'board.sidebar.right') {
        const tab = contribution.tab as { id: string; label: string } | undefined;
        // The tab set is fixed (ADR-023): a contribution fills an existing tab, once.
        if (!tab || !isSidebarTabId(tab.id)) {
          throw new RegistryError(
            `"${id}" must fill one of the sidebar tabs: ${SIDEBAR_TABS.join(', ')}`,
          );
        }
        if (!tab.label.trim()) throw new RegistryError(`"${id}" needs a tab label`);
        const taken = slots.find((s) => s.slot === 'board.sidebar.right' && s.tab.id === tab.id);
        if (taken) {
          throw new RegistryError(`The "${tab.id}" tab is already filled by "${taken.id}"`);
        }
      } else if ('tab' in contribution && contribution.tab !== undefined) {
        throw new RegistryError(`"${id}" carries a tab, but only board.sidebar.right has tabs`);
      }
      claimId('slot', id);
      slots.push(contribution);
    },

    routes: () => [...routes],

    slot(slot, flags) {
      return slots
        .filter((c) => c.slot === slot && isEnabled(c.featureFlag, flags))
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    },

    sidebarTabs(flags) {
      return SIDEBAR_TABS.map((tabId) => ({
        id: tabId,
        contribution:
          slots.find(
            (c): c is ShellSidebarContribution =>
              c.slot === 'board.sidebar.right' &&
              c.tab.id === tabId &&
              isEnabled(c.featureFlag, flags),
          ) ?? null,
      }));
    },
  };
}

export function isEnabled(flag: FeatureFlag | undefined, flags: FeatureFlags): boolean {
  return flag === undefined || flags[flag];
}
