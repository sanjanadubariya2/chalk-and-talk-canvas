/**
 * Shell extension points (module-boundaries §3.2, ADR-023). Owner: Lead Architect.
 * Implemented by the shell (@cat/web, Agent 1); contributed to by feature packages.
 * Framework-neutral: `C` is the component type, which the shell narrows to its React component type.
 */

/** Places in the shell that a package can contribute to. */
export const SHELL_SLOTS = [
  'board.toolbar',
  'board.sidebar.right',
  'board.panel.bottom',
  'app.nav',
] as const;
export type ShellSlot = (typeof SHELL_SLOTS)[number];

/**
 * The right-sidebar tabs. The set and order are fixed by the prototype (ADR-023), so a
 * contribution fills an existing tab and cannot add or move one. `copilot` is filled by
 * @cat/ai-assistant.
 */
export const SIDEBAR_TABS = ['properties', 'toolbox', 'library', 'copilot'] as const;
export type SidebarTabId = (typeof SIDEBAR_TABS)[number];

export interface SidebarTabRef {
  id: SidebarTabId;
  /** Accessible name and visible label. */
  label: string;
  /** Icon name from @cat/ui's icon set. */
  icon: string;
}

/**
 * Feature flag keys. `speech` is off by default (ADR-024); `ai`, `sharing`, `curriculum` and
 * `pdfImport` follow server capabilities (CR-A5-9).
 */
export const FEATURE_FLAGS = [
  'sharing',
  'speech',
  'ai',
  'teachingTools',
  'curriculum',
  'pdfImport',
] as const;
export type FeatureFlag = (typeof FEATURE_FLAGS)[number];

interface SlotContributionBase<C> {
  /** Stable, unique id, for example "teaching-tools/toolbox". */
  id: string;
  component: C;
  /** Ascending order within the slot. */
  order: number;
  /** When set, the contribution is shown only while this flag is on. */
  featureFlag?: FeatureFlag;
}

/** A contribution to the right sidebar must name the existing tab it fills. */
export interface SidebarSlotContribution<C = unknown> extends SlotContributionBase<C> {
  slot: 'board.sidebar.right';
  tab: SidebarTabRef;
}

export interface OtherSlotContribution<C = unknown> extends SlotContributionBase<C> {
  slot: Exclude<ShellSlot, 'board.sidebar.right'>;
  tab?: never;
}

export type SlotContribution<C = unknown> = SidebarSlotContribution<C> | OtherSlotContribution<C>;

export interface RouteContribution<C = unknown> {
  /** Stable, unique id. */
  id: string;
  /** Router path, for example "/courses/:courseId". */
  path: string;
  component: C;
  /** Protected routes redirect to sign-in when there is no session. */
  requiresAuth: boolean;
  featureFlag?: FeatureFlag;
}

export const isShellSlot = (value: string): value is ShellSlot =>
  (SHELL_SLOTS as readonly string[]).includes(value);

export const isSidebarTabId = (value: string): value is SidebarTabId =>
  (SIDEBAR_TABS as readonly string[]).includes(value);

export const isFeatureFlag = (value: string): value is FeatureFlag =>
  (FEATURE_FLAGS as readonly string[]).includes(value);
