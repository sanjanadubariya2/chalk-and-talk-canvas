/**
 * The single shared right sidebar (board.sidebar.right slot): Properties · Toolbox · Library · Copilot.
 * One panel at a time keeps the canvas dominant; it can collapse completely.
 */
import { ArrowDownToLine, ArrowUpToLine, BookOpen, Copy, ExternalLink, LayoutGrid, PanelRightClose, Search, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { FillMode } from '../canvas-engine/CanvasView';
import { bounds, PX_PER_CM, type El, type Page, type Pattern } from '../canvas-engine/model';
import { INK_SLOTS, inkHex, SURFACE_LIST, SURFACES, TEXT_FONTS, type Surface } from '../canvas-engine/surfaces';
import { CATEGORIES, FEATURES, STATUS_LABEL, type FeatureStatus } from '../../features';
import { NOTEBOOKS } from '../../prototype-data';
import { cx, IconButton, ProtoTag, Segmented, Tabs } from '../ui';
import { FEATURE_ICON } from './dock';
import { lowContrastCount } from './InkOptions';
import { useT } from './store';

export type SidebarTab = 'properties' | 'toolbox' | 'library' | 'copilot';

export function Sidebar({ tab, setTab, onClose, properties, toolbox, library, copilot }: {
  tab: SidebarTab; setTab: (t: SidebarTab) => void; onClose: () => void;
  properties: ReactNode; toolbox: ReactNode; library: ReactNode; copilot: ReactNode;
}) {
  const t = useT();
  const tabs: [SidebarTab, string, ReactNode][] = [
    ['properties', t('tab.properties'), <SlidersHorizontal key="p" />], ['toolbox', t('tab.toolbox'), <LayoutGrid key="t" />],
    ['library', t('tab.library'), <BookOpen key="l" />], ['copilot', t('tab.copilot'), <Sparkles key="c" />],
  ];
  return (
    <Tabs.Root value={tab} onValueChange={(v) => setTab(v as SidebarTab)} className="flex flex-col h-full min-h-0 bg-surface">
      <div className="flex items-end gap-1 border-b border-line pl-1 pr-1.5 flex-none">
        <Tabs.List className="tab-list !border-0 flex-1 min-w-0" aria-label="Sidebar">
          {tabs.map(([id, label, icon]) => (
            <Tabs.Trigger key={id} value={id} className="tab flex-1 min-w-0 justify-center !px-1.5 [&>svg]:w-4 [&>svg]:h-4 [&>svg]:flex-none">
              {icon}<span className="truncate">{label}</span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <IconButton label="Collapse sidebar" onClick={onClose} className="mb-0.5"><PanelRightClose /></IconButton>
      </div>
      <Tabs.Content value="properties" className="flex-1 min-h-0 overflow-auto scroll-thin outline-none">{properties}</Tabs.Content>
      <Tabs.Content value="toolbox" className="flex-1 min-h-0 overflow-auto scroll-thin outline-none">{toolbox}</Tabs.Content>
      <Tabs.Content value="library" className="flex-1 min-h-0 overflow-auto scroll-thin outline-none">{library}</Tabs.Content>
      <Tabs.Content value="copilot" className="flex-1 min-h-0 outline-none flex flex-col data-[state=inactive]:hidden">{copilot}</Tabs.Content>
    </Tabs.Root>
  );
}

/* ---------------- Properties ---------------- */
const PATTERNS: { id: Pattern; label: string }[] = [{ id: 'none', label: 'Plain' }, { id: 'dots', label: 'Dots' }, { id: 'grid', label: 'Grid' }, { id: 'lines', label: 'Lines' }, { id: 'music-staff', label: 'Staff' }];
const TYPE_LABEL: Record<El['type'], string> = { stroke: 'Ink', shape: 'Shape', solid: '3D solid', line: 'Line', text: 'Text', image: 'Image', note: 'Sticky note', custom: 'Board element' };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid gap-2"><h3 className="eyebrow">{title}</h3>{children}</section>;
}
function Num({ label, value, onChange, suffix, step = 0.1 }: { label: string; value: number; onChange: (v: number) => void; suffix: string; step?: number }) {
  return (
    <label className="grid gap-0.5 text-xs text-ink-3">{label}
      <span className="flex items-center gap-1"><input type="number" aria-label={label} step={step} className="input !min-h-0 h-9 font-mono text-sm" value={Number(value.toFixed(1))} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v); }} /><span aria-hidden="true">{suffix}</span></span>
    </label>
  );
}

export function PropertiesPanel(p: {
  page: Page; pageIdx: number; selected: El[]; surface: Surface;
  patch: (id: string, patch: Partial<El>) => void; resize: (id: string, wCm: number, hCm: number) => void;
  arrange: (dir: 'front' | 'back') => void; duplicate: () => void; remove: () => void;
  background: (patch: Partial<Pick<Page, 'surface' | 'pattern'>>) => void; bgAll: boolean; setBgAll: (v: boolean) => void;
  renamePage: (title: string) => void;
}) {
  const one = p.selected.length === 1 ? p.selected[0]! : null;
  const colorOf = (el: El): string | null => (el.type === 'stroke' || el.type === 'text' ? el.color : el.type === 'shape' || el.type === 'solid' || el.type === 'line' ? el.stroke : null);
  const setColor = (hex: string) => p.selected.forEach((el) => { if (el.type === 'stroke' || el.type === 'text') p.patch(el.id, { color: hex }); else if (el.type === 'shape' || el.type === 'solid' || el.type === 'line') p.patch(el.id, { stroke: hex, ...(('fill' in el && el.fill) ? { fill: el.fill.length === 9 ? `${hex}33` : hex } : {}) } as Partial<El>); });
  const b = one ? bounds(one) : null;
  return (
    <div className="grid gap-5 p-4">
      {p.selected.length > 0 ? (
        <>
          <div className="flex items-center gap-2"><span className="badge badge-primary">{one ? TYPE_LABEL[one.type] : `${p.selected.length} items`}</span><span className="text-xs text-ink-3">selected</span></div>
          {p.selected.some((el) => colorOf(el)) && (
            <Section title="Colour">
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Colour">
                {INK_SLOTS.map((s) => { const hex = inkHex({ kind: 'slot', slot: s.id }, p.surface); const on = p.selected.every((el) => colorOf(el) === hex); return (
                  <button key={s.id} type="button" role="radio" aria-checked={on} aria-label={s.id === 'default' ? 'Default ink' : s.name} onClick={() => setColor(hex)}
                    className={cx('w-9 h-9 rounded-md grid place-items-center', on ? 'bg-primary-soft' : 'hover:bg-surface-2')}>
                    <span className="w-6 h-6 rounded-full grid place-items-center" style={{ background: SURFACES[p.surface].bg, boxShadow: 'inset 0 0 0 1px var(--c-line-strong)' }}><span className="w-4 h-4 rounded-full" style={{ background: hex }} /></span>
                  </button>
                ); })}
              </div>
            </Section>
          )}
          {one && (one.type === 'shape' || one.type === 'solid') && (
            <Section title="Shape style">
              <Segmented<FillMode> label="Fill" value={!one.fill ? 'none' : one.fill.length === 9 ? 'tint' : 'solid'} onChange={(v) => p.patch(one.id, { fill: v === 'none' ? undefined : v === 'tint' ? `${one.stroke}33` : one.stroke } as Partial<El>)}
                options={[{ value: 'none', label: 'Outline' }, { value: 'tint', label: 'Tint' }, { value: 'solid', label: 'Solid' }]} />
              {one.type === 'shape' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={!!one.dash} onChange={(e) => p.patch(one.id, { dash: e.target.checked } as Partial<El>)} />Dashed outline</label>}
              {one.type === 'shape' && one.shape === 'polygon' && <label className="grid gap-1 text-sm">Sides: {one.sides ?? 6}<input type="range" min={3} max={12} value={one.sides ?? 6} onChange={(e) => p.patch(one.id, { sides: Number(e.target.value) } as Partial<El>)} className="accent-[var(--c-primary)]" /></label>}
              <label className="grid gap-1 text-sm">Line width: {one.strokeWidth}<input type="range" min={1} max={16} value={one.strokeWidth} onChange={(e) => p.patch(one.id, { strokeWidth: Number(e.target.value) } as Partial<El>)} className="accent-[var(--c-primary)]" /></label>
            </Section>
          )}
          {one && one.type === 'line' && (
            <Section title="Line">
              <div className="flex flex-wrap gap-3 text-sm">
                {([['arrowStart', 'Start arrow'], ['arrow', 'End arrow'], ['dash', 'Dashed']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={!!one[k]} onChange={(e) => p.patch(one.id, { [k]: e.target.checked } as Partial<El>)} />{l}</label>)}
              </div>
              {one.dimension && <p className="text-xs text-ink-3">Dimension line: the label shows its length in centimetres.</p>}
            </Section>
          )}
          {one && one.type === 'text' && (
            <Section title="Text">
              <Segmented label="Style" value={one.font ?? 'regular'} onChange={(v) => p.patch(one.id, { font: v } as Partial<El>)} options={TEXT_FONTS.map((f) => ({ value: f.id, label: f.label }))} />
              <div className="flex gap-3 text-sm flex-wrap">
                {([['bold', 'Bold'], ['italic', 'Italic'], ['underline', 'Underline']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={!!one[k]} onChange={(e) => p.patch(one.id, { [k]: e.target.checked } as Partial<El>)} />{l}</label>)}
              </div>
              <Segmented label="Alignment" value={one.align ?? 'left'} onChange={(v) => p.patch(one.id, { align: v } as Partial<El>)} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
              <Num label="Size" value={one.size} suffix="px" step={2} onChange={(v) => p.patch(one.id, { size: Math.max(8, Math.min(400, v)) } as Partial<El>)} />
              <p className="text-xs text-ink-3">Double-click the text on the board to change the words.</p>
            </Section>
          )}
          {one && b && one.type !== 'text' && (
            <Section title="Size and angle">
              <div className="grid grid-cols-3 gap-2">
                <Num label="Width" value={b.w / PX_PER_CM} suffix="cm" onChange={(v) => p.resize(one.id, v, b.h / PX_PER_CM)} />
                <Num label="Height" value={b.h / PX_PER_CM} suffix="cm" onChange={(v) => p.resize(one.id, b.w / PX_PER_CM, v)} />
                <Num label="Rotate" value={one.rotation ?? 0} suffix="°" step={1} onChange={(v) => p.patch(one.id, { rotation: ((v % 360) + 360) % 360 })} />
              </div>
            </Section>
          )}
          <Section title="Arrange">
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => p.arrange('front')}><ArrowUpToLine />To front</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => p.arrange('back')}><ArrowDownToLine />To back</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={p.duplicate}><Copy />Duplicate</button>
              <button type="button" className="btn btn-sm btn-ghost text-danger" onClick={p.remove}><Trash2 />Delete</button>
            </div>
          </Section>
        </>
      ) : (
        <p className="text-sm text-ink-2">Select something on the page (V) to change its colour, size, angle or order. Page settings are below.</p>
      )}
      <div className="border-t border-line pt-4 grid gap-4">
        <Section title={`Page ${p.pageIdx + 1}`}>
          <label className="grid gap-1 text-xs text-ink-3">Title<input id="page-title" className="input text-sm" value={p.page.title} onChange={(e) => p.renamePage(e.target.value)} /></label>
        </Section>
        <Section title="Background">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Surface">
            {SURFACE_LIST.map((s) => { const low = lowContrastCount(p.page.elements, s.id); return (
              <button key={s.id} type="button" role="radio" aria-checked={p.page.surface === s.id} onClick={() => p.background({ surface: s.id })}
                className={cx('rounded-md border p-1 grid gap-1 text-left', p.page.surface === s.id ? 'border-primary ring-2 ring-[var(--c-primary-soft)]' : 'border-line hover:bg-surface-2')}>
                <span className="h-10 rounded-sm grid place-items-center font-semibold" style={{ background: s.bg, color: s.ink }}>Aa</span>
                <span className="text-xs font-semibold px-0.5">{s.label}</span>
                {low > 0 && p.page.surface !== s.id && <span className="text-[10px] text-warning px-0.5 leading-tight">{low} hard to see</span>}
              </button>
            ); })}
          </div>
          <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Pattern">
            {PATTERNS.map((pt) => <button key={pt.id} type="button" role="radio" aria-checked={p.page.pattern === pt.id} onClick={() => p.background({ pattern: pt.id })} className={cx('rounded-sm text-xs font-semibold py-2', p.page.pattern === pt.id ? 'bg-primary-soft text-primary' : 'bg-surface-2 hover:bg-surface-3')}>{pt.label}</button>)}
          </div>
          <Segmented label="Apply background to" value={p.bgAll ? 'all' : 'this'} onChange={(v) => p.setBgAll(v === 'all')} options={[{ value: 'this', label: 'This page' }, { value: 'all', label: 'All pages' }]} />
          <p className="text-xs text-ink-3">Independent of the app’s light or dark mode. Writing keeps its colours; new ink uses the shade for this background.</p>
        </Section>
      </div>
    </div>
  );
}

/* ---------------- Toolbox tab ---------------- */
const STATUS_BADGE: Record<FeatureStatus, string> = { existing: 'badge', new: 'badge-primary', integration: 'badge-warning', deferred: 'badge' };
export function ToolboxTab({ onLaunch, onOpenFull }: { onLaunch: (spec: string) => void; onOpenFull: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const w = q.trim().toLowerCase();
    // Name matches first (starts with, then contains), then matches in the description or keywords.
    const rank = (n: string) => (!w ? 0 : n.toLowerCase().startsWith(w) ? 0 : n.toLowerCase().includes(w) ? 1 : 2);
    return FEATURES.filter((f) => f.status !== 'deferred' && f.launch && `${f.name} ${f.description} ${f.keywords ?? ''}`.toLowerCase().includes(w))
      .map((f, i) => ({ f, i })).sort((a, b) => rank(a.f.name) - rank(b.f.name) || a.i - b.i).map((x) => x.f);
  }, [q]);
  return (
    <div className="grid gap-3 p-4">
      <label className="relative block"><span className="sr-only">Search all tools</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
        <input id="toolbox-search" className="input pl-9" placeholder={`Search ${FEATURES.filter((f) => f.status !== 'deferred').length} tools`} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {(q.trim() ? [{ id: 'results', label: `${list.length} best matches`, items: list }] : CATEGORIES.map((c) => ({ id: c.id, label: c.label, items: list.filter((f) => f.category === c.id) }))).map((c) => {
        if (!c.items.length) return null;
        return (
          <section key={c.id} className="grid gap-1.5">
            <h3 className="eyebrow">{c.label}</h3>
            <ul className="grid gap-1">
              {c.items.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => onLaunch(f.launch!)} className="w-full text-left rounded-md px-2 py-1.5 flex items-center gap-2.5 hover:bg-surface-2 min-h-target">
                    <span className="w-8 h-8 rounded-md grid place-items-center bg-surface-2 flex-none [&>svg]:w-4 [&>svg]:h-4">{FEATURE_ICON[f.id] ?? <Sparkles />}</span>
                    <span className="flex-1 min-w-0 grid"><span className="text-sm font-semibold truncate">{f.name}</span>{q.trim() && <span className="text-xs text-ink-3">{CATEGORIES.find((x) => x.id === f.category)?.label}</span>}</span>
                    {f.status !== 'existing' && <span className={cx('badge !text-[10px]', STATUS_BADGE[f.status])}>{STATUS_LABEL[f.status]}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!list.length && <p className="text-sm text-ink-3">No tools match “{q}”.</p>}
      <button type="button" className="btn btn-secondary" onClick={onOpenFull}><ExternalLink />Open the full Toolbox and feature inventory</button>
    </div>
  );
}

/* ---------------- Library tab (notebook search while teaching) ---------------- */
export function LibraryTab({ query, setQuery, lessonPanel, onOpenBoard, onOpenReader }: {
  query: string; setQuery: (q: string) => void; lessonPanel: ReactNode; onOpenBoard: (id: string) => void; onOpenReader: (rid: string) => void;
}) {
  const [source, setSource] = useState<'all' | 'mine' | 'school'>('all');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = NOTEBOOKS.filter((n) => (source === 'all' || n.source === source) && words.every((w) => (n.title + ' ' + n.subject + ' ' + n.keywords).toLowerCase().includes(w)));
  return (
    <div className="grid gap-4 p-4">
      <div className="grid gap-2">
        <label className="relative block"><span className="sr-only">Search notebooks</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
          <input id="nb-search" className="input pl-9" placeholder="Search notebooks and worksheets" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <Segmented label="Storage" value={source} onChange={setSource} options={[{ value: 'all', label: 'All' }, { value: 'mine', label: 'My storage' }, { value: 'school', label: 'School library' }]} />
        <div className="flex items-start gap-2 text-xs text-ink-3"><ProtoTag>Sample storage</ProtoTag><span>Fictional notebooks. Connecting your or your school’s storage needs the storage and curriculum APIs.</span></div>
      </div>
      {query.trim() && (
        <ul className="grid gap-2" aria-live="polite">
          {results.map((n) => (
            <li key={n.id} className="card p-2.5 flex items-center gap-2.5">
              <span className={cx('w-9 h-11 rounded-xs grid place-items-center text-[10px] font-bold flex-none', n.kind === 'board' ? 'bg-primary-soft text-primary' : 'bg-danger-soft text-danger')}>{n.kind === 'board' ? 'BRD' : 'PDF'}</span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-semibold truncate">{n.title}</span><span className="text-xs text-ink-3">{n.source === 'mine' ? 'My storage' : 'School library'} · {n.level} · {n.pages} pages</span></span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => (n.boardId ? onOpenBoard(n.boardId) : n.resourceId && onOpenReader(n.resourceId))}>Open</button>
            </li>
          ))}
          {!results.length && <li className="text-sm text-ink-3">No notebooks match “{query}”.</li>}
        </ul>
      )}
      <div className="border-t border-line pt-3">{lessonPanel}</div>
    </div>
  );
}

export const surfaceLabel = (s: Surface) => SURFACES[s].label;
