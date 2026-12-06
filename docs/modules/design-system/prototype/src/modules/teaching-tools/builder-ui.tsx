/**
 * Insert → Formats: one window that builds tables, mind maps, timelines, flows and more from plain text,
 * with a live preview. The result is ordinary board content: every box, line and word stays editable.
 */
import { FileSpreadsheet, Minus, Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx } from '../ui';
import {
  buildCycle, buildDoc, buildHierarchy, buildKanban, buildMindMap, buildProcess, buildSlide, buildTable, buildTChart, buildTimeline, buildVenn, lookFor, parseCsv,
} from './builders';
import { ElementsPreview } from './preview';

export type FormatId = 'table' | 'mindmap' | 'hierarchy' | 'process' | 'cycle' | 'timeline' | 'kanban' | 'venn' | 'tchart' | 'doc' | 'slide';
export const FORMATS: { id: FormatId; label: string; hint: string }[] = [
  { id: 'table', label: 'Table', hint: 'Type into the cells. Import a CSV file saved from Excel or Google Sheets.' },
  { id: 'mindmap', label: 'Mind map', hint: 'First line is the centre. Each line below is a branch; indent a line (two spaces or a tab) to add it under the branch above.' },
  { id: 'hierarchy', label: 'Tree diagram', hint: 'First line is the top. Indent lines to place them under the line above.' },
  { id: 'process', label: 'Process flow', hint: 'One step per line, in order.' },
  { id: 'cycle', label: 'Cycle', hint: 'One stage per line; the last stage leads back to the first.' },
  { id: 'timeline', label: 'Timeline', hint: 'One event per line, as “date: event”.' },
  { id: 'kanban', label: 'Kanban', hint: 'A column name per line, with indented cards under it.' },
  { id: 'venn', label: 'Venn diagram', hint: 'Name both sets, then list what belongs only to each and to both.' },
  { id: 'tchart', label: 'T-chart', hint: 'Two headings and a list for each side.' },
  { id: 'doc', label: 'Document', hint: 'A framed block of writing: a title and paragraphs.' },
  { id: 'slide', label: 'Slide', hint: 'Adds a new page with a title and bullet points. Teach mode presents pages as slides.' },
];

const SAMPLES: Record<string, string> = {
  mindmap: 'Photosynthesis\nInputs\n  Light\n  Water\n  Carbon dioxide\nOutputs\n  Glucose\n  Oxygen\nWhere\n  Chloroplasts\n  Leaves',
  hierarchy: 'Living things\nPlants\n  Flowering\n  Non-flowering\nAnimals\n  Vertebrates\n  Invertebrates',
  process: 'Read the question\nUnderline key words\nPlan the answer\nWrite it out\nCheck your work',
  cycle: 'Evaporation\nCondensation\nPrecipitation\nCollection',
  timeline: '1947: Independence\n1950: Constitution in force\n1969: ISRO founded\n1991: Economic reforms\n2023: Chandrayaan-3 lands',
  kanban: 'To do\n  Research the topic\n  Find two sources\nDoing\n  Draft the poster\nDone\n  Choose a title',
};

/** A pending table handed over by Insert → Files (CSV). Read once by the next Table window. */
export const builderSeed: { cells: string[][] | null } = { cells: null };

export function BuilderBody({ api, initial }: { api: BoardApi; initial?: string }) {
  const [fmt, setFmt] = useState<FormatId>(() => (FORMATS.some((f) => f.id === initial?.split(':')[0]) ? (initial!.split(':')[0] as FormatId) : 'table'));
  const look = lookFor(api.ink, api.surface);
  const [cells, setCells] = useState<string[][]>(() => {
    if (builderSeed.cells) { const c = builderSeed.cells; builderSeed.cells = null; return c; }
    const m = /^table:(\d+)x(\d+)$/.exec(initial ?? ''); const r = m ? Number(m[1]) : 4, c = m ? Number(m[2]) : 4;
    return Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => (i === 0 ? `Heading ${j + 1}` : '')));
  });
  const [header, setHeader] = useState(true);
  const [src, setSrc] = useState<Record<string, string>>({ ...SAMPLES });
  const [venn, setVenn] = useState({ a: 'Mammals', b: 'Birds', onlyA: 'Fur\nLive young', both: 'Warm-blooded\nBreathe air', onlyB: 'Feathers\nLay eggs' });
  const [tc, setTc] = useState({ left: 'Advantages', right: 'Disadvantages', li: 'Renewable\nNo fuel cost', ri: 'Weather dependent\nNeeds space' });
  const [doc, setDoc] = useState({ title: 'Key idea', body: 'Write the explanation here. It wraps inside the frame, and every word stays editable on the board.' });
  const [slide, setSlide] = useState({ title: 'Today’s objectives', bullets: 'Explain what a fraction is\nFind equivalent fractions\nCompare fractions with different denominators' });
  const fileRef = useRef<HTMLInputElement>(null);
  const [csvMsg, setCsvMsg] = useState('');

  const els = useMemo(() => {
    const text = src[fmt] ?? '';
    switch (fmt) {
      case 'table': return buildTable(cells, look, { header });
      case 'mindmap': return buildMindMap(text, look);
      case 'hierarchy': return buildHierarchy(text, look);
      case 'process': return buildProcess(text, look);
      case 'cycle': return buildCycle(text, look);
      case 'timeline': return buildTimeline(text, look);
      case 'kanban': return buildKanban(text, look);
      case 'venn': return buildVenn(venn.a, venn.b, venn.onlyA, venn.both, venn.onlyB, look);
      case 'tchart': return buildTChart(tc.left, tc.right, tc.li, tc.ri, look);
      case 'doc': return buildDoc(doc.title, doc.body, look);
      case 'slide': return buildSlide(slide.title, slide.bullets, look);
    }
  }, [fmt, cells, header, src, venn, tc, doc, slide, look.ink, api.surface]); // eslint-disable-line react-hooks/exhaustive-deps
  const def = FORMATS.find((f) => f.id === fmt)!;
  const resize = (dr: number, dc: number) => setCells((cs) => {
    const r = Math.min(20, Math.max(1, cs.length + dr)), c = Math.min(10, Math.max(1, (cs[0]?.length ?? 1) + dc));
    return Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => cs[i]?.[j] ?? ''));
  });
  const field = 'input text-sm';
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Format
        <select id="builder-format" className="input text-sm" value={fmt} onChange={(e) => setFmt(e.target.value as FormatId)}>{FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
      </label>
      <p className="text-xs text-ink-3">{def.hint}</p>
      {fmt === 'table' && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Rows</span><Stepper label="rows" value={cells.length} onMinus={() => resize(-1, 0)} onPlus={() => resize(1, 0)} />
            <span>Columns</span><Stepper label="columns" value={cells[0]?.length ?? 0} onMinus={() => resize(0, -1)} onPlus={() => resize(0, 1)} />
            <label className="flex items-center gap-1.5 ml-auto"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={header} onChange={(e) => setHeader(e.target.checked)} />Header row</label>
          </div>
          <div className="overflow-auto max-h-48 scroll-thin border border-line rounded-md">
            <table className="text-sm border-collapse">
              <tbody>{cells.map((row, i) => <tr key={i}>{row.map((c, j) => (
                <td key={j} className="border border-line p-0"><input aria-label={`Row ${i + 1}, column ${j + 1}`} className={cx('w-28 px-2 py-1 bg-transparent outline-none focus:bg-primary-soft', header && i === 0 && 'font-semibold')} value={c}
                  onChange={(e) => setCells((cs) => cs.map((r, a) => (a === i ? r.map((v, b) => (b === j ? e.target.value : v)) : r)))} /></td>
              ))}</tr>)}</tbody>
            </table>
          </div>
          <input ref={fileRef} type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" className="sr-only" aria-label="Choose a CSV file"
            onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
              const rows = parseCsv(await f.text()).slice(0, 20).map((r) => r.slice(0, 10));
              if (!rows.length) { setCsvMsg('That file has no rows.'); return; }
              setCells(rows); setCsvMsg(`Imported ${rows.length} rows from ${f.name}${rows.length === 20 ? ' (first 20 rows)' : ''}.`);
            }} />
          <Button size="sm" icon={<FileSpreadsheet />} onClick={() => fileRef.current?.click()} className="justify-self-start">Import CSV…</Button>
          {csvMsg && <p className="text-xs text-ink-3" role="status">{csvMsg}</p>}
        </div>
      )}
      {['mindmap', 'hierarchy', 'process', 'cycle', 'timeline', 'kanban'].includes(fmt) && (
        <textarea id="builder-text" aria-label={`${def.label} text`} className={cx(field, 'font-mono min-h-[150px]')} value={src[fmt] ?? ''} onChange={(e) => setSrc((s) => ({ ...s, [fmt]: e.target.value }))}
          onKeyDown={(e) => { if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); } }} />
      )}
      {fmt === 'venn' && (
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="First set" className={field} value={venn.a} onChange={(e) => setVenn({ ...venn, a: e.target.value })} />
          <input aria-label="Second set" className={field} value={venn.b} onChange={(e) => setVenn({ ...venn, b: e.target.value })} />
          <textarea aria-label="Only in the first set" className={field} value={venn.onlyA} onChange={(e) => setVenn({ ...venn, onlyA: e.target.value })} />
          <textarea aria-label="Only in the second set" className={field} value={venn.onlyB} onChange={(e) => setVenn({ ...venn, onlyB: e.target.value })} />
          <textarea aria-label="In both sets" className={cx(field, 'col-span-2')} value={venn.both} onChange={(e) => setVenn({ ...venn, both: e.target.value })} />
        </div>
      )}
      {fmt === 'tchart' && (
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="Left heading" className={field} value={tc.left} onChange={(e) => setTc({ ...tc, left: e.target.value })} />
          <input aria-label="Right heading" className={field} value={tc.right} onChange={(e) => setTc({ ...tc, right: e.target.value })} />
          <textarea aria-label="Left list" className={field} value={tc.li} onChange={(e) => setTc({ ...tc, li: e.target.value })} />
          <textarea aria-label="Right list" className={field} value={tc.ri} onChange={(e) => setTc({ ...tc, ri: e.target.value })} />
        </div>
      )}
      {fmt === 'doc' && (<>
        <input aria-label="Document title" className={field} value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} />
        <textarea aria-label="Document text" className={cx(field, 'min-h-[120px]')} value={doc.body} onChange={(e) => setDoc({ ...doc, body: e.target.value })} />
      </>)}
      {fmt === 'slide' && (<>
        <input aria-label="Slide title" className={field} value={slide.title} onChange={(e) => setSlide({ ...slide, title: e.target.value })} />
        <textarea aria-label="Bullet points, one per line" className={cx(field, 'min-h-[100px]')} value={slide.bullets} onChange={(e) => setSlide({ ...slide, bullets: e.target.value })} />
      </>)}
      <ElementsPreview els={els} surface={api.surface} label={`${def.label} preview`} />
      {fmt === 'slide'
        ? <Button variant="primary" onClick={() => api.addPages([{ title: slide.title || 'Slide', elements: els }], 'Slide')}>Add as a new page</Button>
        : <Button variant="primary" disabled={!els.length} onClick={() => api.place(els, def.label)}>Put on board</Button>}
    </div>
  );
}

function Stepper({ label, value, onMinus, onPlus }: { label: string; value: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <span className="inline-flex items-center rounded-md border border-line">
      <button type="button" className="icon-btn !w-8 !h-8" aria-label={`Fewer ${label}`} onClick={onMinus}><Minus /></button>
      <span className="w-7 text-center tabular font-semibold" aria-live="polite">{value}</span>
      <button type="button" className="icon-btn !w-8 !h-8" aria-label={`More ${label}`} onClick={onPlus}><Plus /></button>
    </span>
  );
}
