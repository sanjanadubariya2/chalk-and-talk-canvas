import { describe, expect, it } from 'vitest';
import { ALL_OFF } from '../features/features';
import { createShellRegistry, RegistryError, type FeatureFlags } from './registry';

const C = () => null;
const ON: FeatureFlags = {
  ai: true,
  sharing: true,
  speech: true,
  teachingTools: true,
  curriculum: true,
  pdfImport: true,
};

describe('shell registry: routes', () => {
  it('keeps routes in registration order', () => {
    const r = createShellRegistry();
    r.registerRoute({ id: 'a', path: '/a', component: C, requiresAuth: true });
    r.registerRoute({
      id: 'b',
      path: '/b/:id',
      component: C,
      requiresAuth: false,
      featureFlag: 'sharing',
    });
    expect(r.routes().map((x) => x.id)).toEqual(['a', 'b']);
  });

  it.each([
    ['relative path', 'a'],
    ['root path', '/'],
    ['protocol-relative', '//x'],
    ['query string', '/a?b'],
  ])('rejects a %s', (_name, path) => {
    const r = createShellRegistry();
    expect(() => r.registerRoute({ id: 'x', path, component: C, requiresAuth: false })).toThrow(
      RegistryError,
    );
  });

  it('rejects duplicate ids and paths, and unknown flags', () => {
    const r = createShellRegistry();
    r.registerRoute({ id: 'a', path: '/a', component: C, requiresAuth: false });
    expect(() =>
      r.registerRoute({ id: 'a', path: '/b', component: C, requiresAuth: false }),
    ).toThrow(/Duplicate/);
    expect(() =>
      r.registerRoute({ id: 'c', path: '/a', component: C, requiresAuth: false }),
    ).toThrow(/already/);
    expect(() =>
      r.registerRoute({
        id: 'd',
        path: '/d',
        component: C,
        requiresAuth: false,
        featureFlag: 'beta' as never,
      }),
    ).toThrow(/unknown feature flag/);
  });
});

describe('shell registry: slots', () => {
  it('orders a slot by order then id and hides contributions whose flag is off', () => {
    const r = createShellRegistry();
    r.registerSlot({ id: 'z', slot: 'board.toolbar', component: C, order: 1 });
    r.registerSlot({ id: 'a', slot: 'board.toolbar', component: C, order: 1 });
    r.registerSlot({ id: 'first', slot: 'board.toolbar', component: C, order: -5 });
    r.registerSlot({
      id: 'share',
      slot: 'board.toolbar',
      component: C,
      order: 0,
      featureFlag: 'sharing',
    });
    r.registerSlot({ id: 'nav', slot: 'app.nav', component: C, order: 0 });

    expect(r.slot('board.toolbar', ON).map((c) => c.id)).toEqual(['first', 'share', 'a', 'z']);
    expect(r.slot('board.toolbar', ALL_OFF).map((c) => c.id)).toEqual(['first', 'a', 'z']);
    expect(r.slot('board.panel.bottom', ON)).toEqual([]);
  });

  it('rejects unknown slots, non-finite order and tabs outside the sidebar', () => {
    const r = createShellRegistry();
    expect(() =>
      r.registerSlot({ id: 'x', slot: 'app.footer' as never, component: C, order: 0 }),
    ).toThrow(/unknown slot/);
    expect(() =>
      r.registerSlot({ id: 'y', slot: 'app.nav', component: C, order: Number.NaN }),
    ).toThrow(/finite/);
    expect(() =>
      r.registerSlot({
        id: 'z',
        slot: 'app.nav',
        component: C,
        order: 0,
        tab: { id: 'toolbox', label: 'T', icon: 'x' } as never,
      }),
    ).toThrow(/only board.sidebar.right/);
  });
});

describe('shell registry: sidebar tabs (ADR-023)', () => {
  it('always returns the four fixed tabs in prototype order', () => {
    const r = createShellRegistry();
    r.registerSlot({
      id: 'ai-assistant/copilot',
      slot: 'board.sidebar.right',
      tab: { id: 'copilot', label: 'Copilot', icon: 'Sparkles' },
      component: C,
      order: 0,
      featureFlag: 'ai',
    });
    r.registerSlot({
      id: 'teaching-tools/toolbox',
      slot: 'board.sidebar.right',
      tab: { id: 'toolbox', label: 'Toolbox', icon: 'Ruler' },
      component: C,
      order: 0,
    });

    expect(r.sidebarTabs(ON).map((t) => [t.id, t.contribution?.id ?? null])).toEqual([
      ['properties', null],
      ['toolbox', 'teaching-tools/toolbox'],
      ['library', null],
      ['copilot', 'ai-assistant/copilot'],
    ]);
    // With ai off the Copilot tab stays in place, empty, so the shell can show its unavailable state.
    expect(r.sidebarTabs(ALL_OFF).find((t) => t.id === 'copilot')?.contribution).toBeNull();
  });

  it('cannot add a tab, fill a tab twice or leave the label empty', () => {
    const r = createShellRegistry();
    const fill = (id: string, tabId: string, label = 'L') =>
      r.registerSlot({
        id,
        slot: 'board.sidebar.right',
        tab: { id: tabId as never, label, icon: 'x' },
        component: C,
        order: 0,
      });
    expect(() => fill('a', 'chat')).toThrow(/must fill one of the sidebar tabs/);
    fill('b', 'library');
    expect(() => fill('c', 'library')).toThrow(/already filled by "b"/);
    expect(() => fill('d', 'properties', '  ')).toThrow(/label/);
  });
});
