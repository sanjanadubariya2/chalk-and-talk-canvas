import { describe, expect, it } from 'vitest';
import {
  FEATURE_FLAGS,
  SHELL_SLOTS,
  SIDEBAR_TABS,
  isFeatureFlag,
  isShellSlot,
  isSidebarTabId,
  type SlotContribution,
} from '../extension-points';

describe('shell extension points (module-boundaries §3.2)', () => {
  it('fixes the sidebar tab set and order (ADR-023)', () => {
    expect(SIDEBAR_TABS).toEqual(['properties', 'toolbox', 'library', 'copilot']);
  });

  it('lists the four shell slots', () => {
    expect(SHELL_SLOTS).toEqual([
      'board.toolbar',
      'board.sidebar.right',
      'board.panel.bottom',
      'app.nav',
    ]);
  });

  it('lists the feature flags, including speech (ADR-024)', () => {
    expect(FEATURE_FLAGS).toEqual([
      'sharing',
      'speech',
      'ai',
      'teachingTools',
      'curriculum',
      'pdfImport',
    ]);
  });

  it('guards narrow unknown strings', () => {
    expect(isShellSlot('app.nav')).toBe(true);
    expect(isShellSlot('app.footer')).toBe(false);
    expect(isSidebarTabId('copilot')).toBe(true);
    expect(isSidebarTabId('chat')).toBe(false);
    expect(isFeatureFlag('speech')).toBe(true);
    expect(isFeatureFlag('beta')).toBe(false);
  });

  it('requires a tab on right-sidebar contributions and forbids it elsewhere', () => {
    const sidebar: SlotContribution<string> = {
      id: 'ai-assistant/copilot',
      slot: 'board.sidebar.right',
      tab: { id: 'copilot', label: 'Copilot', icon: 'sparkles' },
      component: 'CopilotPanel',
      order: 0,
      featureFlag: 'ai',
    };
    expect(sidebar.slot).toBe('board.sidebar.right');

    // @ts-expect-error a right-sidebar contribution must name its tab
    const missingTab: SlotContribution<string> = {
      id: 'x',
      slot: 'board.sidebar.right',
      component: 'X',
      order: 0,
    };
    const strayTab: SlotContribution<string> = {
      id: 'y',
      slot: 'app.nav',
      component: 'Y',
      order: 0,
      // @ts-expect-error only right-sidebar contributions carry a tab
      tab: { id: 'toolbox', label: 'T', icon: 'i' },
    };
    expect([missingTab, strayTab]).toHaveLength(2);
  });
});
