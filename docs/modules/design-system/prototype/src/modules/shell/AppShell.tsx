import { FlaskConical, Home as HomeIcon, LayoutGrid, Library, Moon, Palette, Settings, SlidersHorizontal, Sun, Monitor } from 'lucide-react';
import type { StrKey } from '../../i18n';
import type { ReactNode } from 'react';
import { cx, Popover, ProtoTag, Segmented, Switch } from '../ui';
import { PROTO_USER } from '../../prototype-data';
import { useNav, useStore, useT, type Route, type ThemePref, type DensityPref, type AiState } from './store';

export function Logo({ size = 32 }: { size?: number }) {
  // Mark: a slate tile with a single chalk stroke underlining a speech-mark corner ("chalk" + "talk").
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1f3b2d" />
      <path d="M8 11.5h16M8 16.5h10" stroke="#f3f0e2" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M7.5 23.2c4.5-2.2 11.6-2.6 17 .2" stroke="#f2c94c" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

const NAV: { route: Route; key: StrKey; icon: ReactNode; match: Route['name'][] }[] = [
  { route: { name: 'home' }, key: 'nav.boards', icon: <HomeIcon />, match: ['home'] },
  { route: { name: 'library' }, key: 'nav.library', icon: <Library />, match: ['library'] },
  { route: { name: 'toolbox' }, key: 'nav.toolbox', icon: <LayoutGrid />, match: ['toolbox'] },
  { route: { name: 'settings' }, key: 'nav.settings', icon: <Settings />, match: ['settings'] },
  { route: { name: 'review' }, key: 'nav.review', icon: <Palette />, match: ['review'] },
];

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const go = useNav();
  const t = useT();
  return (
    <div className="h-full flex flex-col lg:flex-row">
      {/* Desktop/panel: left rail. Tablet/phone: top bar + bottom tabs. */}
      <nav aria-label="Main" className="hidden lg:flex flex-col w-[232px] flex-none border-r border-line bg-surface px-3 py-4 gap-1">
        <div className="flex items-center gap-2.5 px-2 pb-5">
          <Logo />
          <div className="leading-tight"><div className="font-display font-semibold text-[15px]">Chalk-and-Talk</div><div className="text-xs text-ink-3">Canvas</div></div>
        </div>
        {NAV.map((n) => {
          const on = n.match.includes(route.name);
          return (
            <button key={n.key} type="button" onClick={() => go(n.route)} aria-current={on ? 'page' : undefined}
              className={cx('flex items-center gap-3 min-h-target px-3 rounded-md text-sm font-semibold [&>svg]:w-5 [&>svg]:h-5', on ? 'bg-primary-soft text-primary' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
              {n.icon}{t(n.key)}
            </button>
          );
        })}
        <div className="mt-auto grid gap-2">
          <PrototypeControls />
          <div className="flex items-center gap-2.5 px-2 pt-2 border-t border-line">
            <span className="w-8 h-8 rounded-full bg-chalk-soft grid place-items-center text-xs font-bold">{PROTO_USER.name.split(' ').map((s) => s[0]).join('')}</span>
            <span className="text-sm font-semibold truncate">{PROTO_USER.name}</span>
          </div>
        </div>
      </nav>
      <header className="lg:hidden flex items-center gap-2 px-4 min-h-[56px] border-b border-line bg-surface flex-none"
        style={{ paddingLeft: 'max(16px, env(safe-area-inset-left))', paddingRight: 'max(16px, env(safe-area-inset-right))' }}>
        <Logo size={28} /><span className="font-display font-semibold flex-1">Chalk-and-Talk</span>
        <PrototypeControls compact />
      </header>
      <main id="main" className="flex-1 min-h-0 min-w-0 overflow-auto scroll-thin">
        <div className="mx-auto w-full max-w-[1320px] pt-6 md:pt-8" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left))', paddingRight: 'max(16px, env(safe-area-inset-right))' }}>
          {children}
        </div>
      </main>
      <nav aria-label="Main" className="lg:hidden flex border-t border-line bg-surface flex-none" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {NAV.map((n) => {
          const on = n.match.includes(route.name);
          return (
            <button key={n.key} type="button" onClick={() => go(n.route)} aria-current={on ? 'page' : undefined}
              className={cx('flex-1 grid justify-items-center gap-0.5 py-2 min-h-[56px] text-xs font-semibold [&>svg]:w-5 [&>svg]:h-5', on ? 'text-primary' : 'text-ink-3')}>
              {n.icon}{t(n.key)}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** Review-only controls so the product owner can switch theme, density and states. Not a product feature. */
export function PrototypeControls({ compact }: { compact?: boolean }) {
  const { prefs, setPref, density } = useStore();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={cx('btn btn-sm border border-dashed border-line-strong', compact ? 'btn-ghost' : 'btn-ghost justify-start w-full')}>
          <FlaskConical />{compact ? 'Prototype' : 'Prototype settings'}
        </button>
      </Popover.Trigger>
      <Popover.Content side={compact ? 'bottom' : 'right'} align={compact ? 'end' : 'end'} className="w-[min(340px,calc(100vw-24px))] grid gap-4">
        <div className="flex items-center justify-between"><span className="font-semibold">Prototype settings</span><ProtoTag>Review only</ProtoTag></div>
        <div className="grid gap-1.5">
          <span className="field-label">App appearance</span>
          <Segmented<ThemePref> label="App appearance" value={prefs.theme} onChange={(v) => setPref('theme', v)} options={[
            { value: 'light', label: 'Light', icon: <Sun /> }, { value: 'dark', label: 'Dark', icon: <Moon /> },
            { value: 'system', label: 'Auto', icon: <Monitor /> }]} />
          <span className="field-hint">Changes the app around the board. Each page keeps its own background (Paper, Graphite or Chalkboard), set from the board.</span>
        </div>
        <div className="grid gap-1.5">
          <span className="field-label">Density <span className="font-normal text-ink-3">(now: {density})</span></span>
          <Segmented<DensityPref> label="Density" value={prefs.density} onChange={(v) => setPref('density', v)} options={[
            { value: 'auto', label: 'Auto' }, { value: 'compact', label: 'Laptop' }, { value: 'comfortable', label: 'Tablet' }, { value: 'panel', label: 'Panel' }]} />
          <span className="field-hint">Auto picks Panel on large touch screens, Tablet on touch devices, Laptop otherwise.</span>
        </div>
        <div className="grid gap-1.5">
          <span className="field-label">Copilot state</span>
          <Segmented<AiState> label="Copilot state" value={prefs.aiState} onChange={(v) => setPref('aiState', v)} options={[
            { value: 'ready', label: 'Ready' }, { value: 'not-configured', label: 'Off' }, { value: 'error', label: 'Error' }]} />
        </div>
        <label className="flex items-center gap-3 justify-between">
          <span className="grid"><span className="field-label">Draw with stylus only</span><span className="field-hint">Fingers pan and pinch; the pen draws.</span></span>
          <Switch label="Draw with stylus only" checked={prefs.penOnly} onChange={(v) => setPref('penOnly', v)} />
        </label>
        <label className="flex items-center gap-3 justify-between">
          <span className="grid"><span className="field-label">First-run home</span><span className="field-hint">Shows the empty state.</span></span>
          <Switch label="First-run home" checked={prefs.emptyHome} onChange={(v) => setPref('emptyHome', v)} />
        </label>
        <div className="flex items-center gap-2 text-xs text-ink-3"><SlidersHorizontal className="w-3.5 h-3.5" />Settings stay in this browser only.</div>
      </Popover.Content>
    </Popover.Root>
  );
}
