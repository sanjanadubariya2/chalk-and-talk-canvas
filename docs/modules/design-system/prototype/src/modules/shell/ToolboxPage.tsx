/**
 * Toolbox: the Feature Library. Every teaching tool in one searchable place, grouped the way the board
 * dock groups them, with an honest status for each and an inventory view for planning.
 */
import { ArrowRight, LayoutGrid, Search, Sparkles, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORIES, FEATURES, STATUS_LABEL, type CategoryId, type Feature, type FeatureStatus } from '../../features';
import { cx, ProtoTag, Segmented } from '../ui';
import { CATEGORY_ICON, FEATURE_ICON } from './dock';
import { lastPageByBoard } from './Workspace';
import { pendingLaunch, useNav, useStore } from './store';

const BADGE: Record<FeatureStatus, string> = { existing: 'badge', new: 'badge-primary', integration: 'badge-warning', deferred: 'badge' };
/** A sensible board to demonstrate each category on. */
const DEMO_BOARD: Partial<Record<CategoryId, string>> = { maths: 'b-angles', science: 'b-forces', geography: 'b-forces', shapes: 'b-quadratics' };

export function ToolboxPage({ category }: { category?: string }) {
  const go = useNav();
  const { boards } = useStore();
  const [q, setQ] = useState('');
  const [view, setView] = useState<'cards' | 'inventory'>('cards');
  const [status, setStatus] = useState<'all' | FeatureStatus>('all');
  const [cat, setCat] = useState<CategoryId | 'all'>((CATEGORIES.find((c) => c.id === category)?.id) ?? 'all');
  const list = useMemo(() => FEATURES.filter((f) => (cat === 'all' || f.category === cat) && (status === 'all' || f.status === status) &&
    (f.name + ' ' + f.description + ' ' + (f.keywords ?? '') + ' ' + (f.note ?? '')).toLowerCase().includes(q.toLowerCase())), [q, cat, status]);
  const counts = (s: FeatureStatus) => FEATURES.filter((f) => f.status === s).length;
  const open = (f: Feature) => {
    if (!f.launch) return;
    if (f.launch.startsWith('route:')) { const r = f.launch.slice(6); go(r === 'settings' ? { name: 'settings' } : r === 'library' ? { name: 'library' } : { name: 'home' }); return; }
    pendingLaunch.featureId = f.id;
    const recent = [...lastPageByBoard.keys()].pop();
    const target = DEMO_BOARD[f.category] ?? recent ?? 'b-fractions';
    go({ name: 'board', id: boards.some((b) => b.id === target) ? target : boards[0]!.id });
  };
  return (
    <div className="grid gap-6 pb-12">
      <header className="flex flex-wrap items-end gap-3 justify-between">
        <div className="grid gap-1">
          <h1 className="text-3xl">Toolbox</h1>
          <p className="text-ink-2 text-sm" style={{ maxWidth: '68ch' }}>Every teaching tool in Chalk-and-Talk Canvas, grouped the way the board dock groups them. Open any tool straight onto a board.</p>
        </div>
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'cards', label: 'Tools', icon: <LayoutGrid /> }, { value: 'inventory', label: 'Feature inventory', icon: <Table2 /> }]} />
      </header>

      <div className="grid sm:grid-cols-4 gap-3">
        {(['existing', 'new', 'integration', 'deferred'] as FeatureStatus[]).map((s) => (
          <button key={s} type="button" onClick={() => setStatus(status === s ? 'all' : s)} aria-pressed={status === s}
            className={cx('card p-3 text-left grid gap-0.5', status === s && '!border-primary ring-2 ring-[var(--c-primary-soft)]')}>
            <span className="font-mono text-2xl tabular">{counts(s)}</span>
            <span className="text-sm font-semibold">{STATUS_LABEL[s]}</span>
            <span className="text-xs text-ink-3">{s === 'existing' ? 'Kept from earlier rounds' : s === 'new' ? 'Added in this prototype, interactive' : s === 'integration' ? 'Honest state; needs a service' : 'Not in the prototype, with reason'}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <label className="relative block flex-1 min-w-[220px]"><span className="sr-only">Search tools</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
          <input id="tb-q" className="input pl-9" placeholder="Search: protractor, molecules, cursive, split screen…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <ProtoTag>{FEATURES.length} features catalogued</ProtoTag>
      </div>

      <nav aria-label="Categories" className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={cat === 'all'} onClick={() => setCat('all')} className={cx('badge cursor-pointer !py-1 !px-3', cat === 'all' ? 'badge-primary' : 'hover:bg-surface-3')}>All</button>
        {CATEGORIES.filter((c) => FEATURES.some((f) => f.category === c.id)).map((c) => (
          <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)} className={cx('badge cursor-pointer !py-1 !px-3 [&>svg]:!w-3.5 [&>svg]:!h-3.5', cat === c.id ? 'badge-primary' : 'hover:bg-surface-3')}>{CATEGORY_ICON[c.id]}{c.label}</button>
        ))}
      </nav>

      {view === 'cards' ? (
        CATEGORIES.filter((c) => list.some((f) => f.category === c.id)).map((c) => (
          <section key={c.id} aria-labelledby={`tb-${c.id}`} className="grid gap-3">
            <div className="flex items-baseline gap-3"><h2 id={`tb-${c.id}`} className="text-xl">{c.label}</h2><span className="text-sm text-ink-3">{c.blurb}</span></div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3">
              {list.filter((f) => f.category === c.id).map((f) => (
                <li key={f.id} className={cx('card p-4 grid gap-2 content-start', f.status === 'deferred' && 'bg-surface-2 border-dashed')}>
                  <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-md grid place-items-center bg-primary-soft text-primary flex-none [&>svg]:w-5 [&>svg]:h-5">{FEATURE_ICON[f.id] ?? CATEGORY_ICON[f.category] ?? <Sparkles />}</span>
                    <div className="grid gap-1 min-w-0 flex-1">
                      <span className="font-semibold leading-tight">{f.name}</span>
                      <span className="flex gap-1.5 flex-wrap"><span className={cx('badge', BADGE[f.status])}>{STATUS_LABEL[f.status]}</span>{f.source === 'huecanvas' && <span className="badge">From research</span>}</span>
                    </div>
                  </div>
                  <p className="text-sm text-ink-2">{f.description}</p>
                  {f.example && <p className="text-xs text-ink-3"><b>In a lesson:</b> {f.example}</p>}
                  {f.note && <p className={cx('text-xs', f.status === 'deferred' ? 'text-ink-2' : 'text-warning')}>{f.note}</p>}
                  {f.status !== 'deferred' && f.launch && (
                    <button type="button" className="btn btn-secondary btn-sm justify-self-start mt-1" onClick={() => open(f)}>Open {f.launch.startsWith('route:') ? '' : 'on a board'}<ArrowRight /></button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead><tr className="text-left text-xs text-ink-3 border-b border-line"><th className="p-3 font-semibold">Feature</th><th className="font-semibold">Area</th><th className="font-semibold">Status</th><th className="font-semibold">Source</th><th className="font-semibold w-[40%]">Notes</th></tr></thead>
            <tbody>
              {list.map((f) => (
                <tr key={f.id} className="border-t border-line align-top">
                  <td className="p-3 font-semibold">{f.name}</td>
                  <td className="py-3 pr-3 text-ink-2">{CATEGORIES.find((c) => c.id === f.category)?.label}</td>
                  <td className="py-3 pr-3"><span className={cx('badge', BADGE[f.status])}>{STATUS_LABEL[f.status]}</span></td>
                  <td className="py-3 pr-3 text-ink-3">{f.source === 'agreed' ? 'Agreed' : f.source === 'huecanvas' ? 'Research' : 'Both'}</td>
                  <td className="py-3 pr-3 text-ink-2">{f.note ?? f.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!list.length && <p className="text-sm text-ink-3">Nothing matches. Try another word or clear the filters.</p>}
    </div>
  );
}
