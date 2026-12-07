/**
 * Board dialogs and screen overlays: share and export, join a meeting, find on board, spotlight and shade.
 * Share links need the sharing backend (planned in ADR-019; the prototype has none), so the dialog says no link exists
 * rather than inventing one. Export and board files work entirely in the browser.
 */
import { AlertTriangle, Download, ExternalLink, FileJson, Image as ImageIcon, Link2, Lock, MonitorPlay, Search, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { bounds, type Board, type El } from '../canvas-engine/model';
import { Button, cx, Dialog, Tabs } from '../ui';

/* ---------------- Export helpers ---------------- */
/** Standalone SVG of the page content, cropped to what is on it. Fonts fall back to the viewer's system fonts. */
export function pageSvg(svg: SVGSVGElement, els: El[]): { svg: string; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of els) { const b = bounds(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  if (!els.length) { x0 = 0; y0 = 0; x1 = 800; y1 = 500; }
  const pad = 40, w = Math.ceil(x1 - x0 + pad * 2), h = Math.ceil(y1 - y0 + pad * 2);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w)); clone.setAttribute('height', String(h)); clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
  clone.removeAttribute('class');
  const world = clone.querySelector(':scope > g'); world?.setAttribute('transform', `translate(${pad - x0} ${pad - y0})`);
  clone.querySelector('pattern')?.setAttribute('patternTransform', `translate(${pad - x0} ${pad - y0})`);
  const cs = getComputedStyle(document.documentElement);
  const vars = ['--font-ui', '--font-display', '--font-mono', '--c-chalk', '--c-surface', '--c-ink', '--c-ink-2'].map((v) => `${v}:${cs.getPropertyValue(v)}`).join(';');
  clone.setAttribute('style', `${clone.getAttribute('style') ?? ''};${vars};background:${(clone.style.getPropertyValue('--cv-bg') || '#fff')}`);
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', 'var(--cv-bg)');
  clone.insertBefore(bg, clone.firstChild);
  return { svg: new XMLSerializer().serializeToString(clone), w, h };
}
async function svgToPng(svg: string, w: number, h: number): Promise<string> {
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const scale = Math.min(2, 4096 / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
function blobUrl(text: string, type: string) { return URL.createObjectURL(new Blob([text], { type })); }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'board';

/* ---------------- Share and export ---------------- */
export function ShareDialog({ open, onOpenChange, board, pageIdx, getSvg, onImport, onPresent, initialTab = 'share' }: {
  open: boolean; onOpenChange: (o: boolean) => void; board: Board; pageIdx: number;
  getSvg: () => SVGSVGElement | null; onImport: (b: Board) => void; onPresent: () => void; initialTab?: 'share' | 'export' | 'file';
}) {
  const [tab, setTab] = useState(initialTab);
  const [png, setPng] = useState<string | null>(null);
  const [svgUrl, setSvgUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setTab(initialTab); setPng(null); setSvgUrl(null); setErr(''); setImportMsg(null); } }, [open, initialTab]);
  useEffect(() => () => { if (svgUrl) URL.revokeObjectURL(svgUrl); if (fileUrl) URL.revokeObjectURL(fileUrl); }, [svgUrl, fileUrl]);
  const page = board.pages[pageIdx]!;
  const makeImages = async () => {
    setErr('');
    const s = getSvg(); if (!s) { setErr('Open the board to export it.'); return; }
    try {
      const { svg, w, h } = pageSvg(s, page.elements);
      setSvgUrl(blobUrl(svg, 'image/svg+xml'));
      setPng(await svgToPng(svg, w, h));
    } catch { setErr('This browser could not draw the picture. Try SVG, or another browser.'); }
  };
  const importFile = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Partial<Board> & { format?: string };
      if (data.format !== 'chalk-and-talk-board/1' || !Array.isArray(data.pages) || !data.pages.length) throw new Error('shape');
      onImport({ ...(data as Board), title: `${data.title ?? 'Imported board'} (copy)` });
      setImportMsg({ ok: true, text: `Opened “${data.title}” as a new board.` });
    } catch { setImportMsg({ ok: false, text: 'That file is not a Chalk-and-Talk board file (.board.json).' }); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Share and export" description={board.title} size="lg">
      <Tabs.Root value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <Tabs.List className="tab-list" aria-label="Share and export">
          <Tabs.Trigger value="share" className="tab"><Link2 className="w-4 h-4" />Share</Tabs.Trigger>
          <Tabs.Trigger value="export" className="tab"><ImageIcon className="w-4 h-4" />Picture of page</Tabs.Trigger>
          <Tabs.Trigger value="file" className="tab"><FileJson className="w-4 h-4" />Board file</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="share" className="pt-4 grid gap-3 outline-none">
          <div className="rounded-lg border border-line p-3 flex gap-3 items-start">
            <Lock className="w-5 h-5 text-ink-3 flex-none mt-0.5" />
            <div className="grid gap-1 text-sm">
              <b>Only you can open this board</b>
              <span className="text-ink-2">Share links (view, copy or edit) need the sharing service, which is not connected. View links and Copy board are planned, but this prototype has no backend, so no link has been created.</span>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-2">
            <Button icon={<MonitorPlay />} onClick={() => { onOpenChange(false); onPresent(); }}>Present on this screen</Button>
            <Button icon={<ImageIcon />} onClick={() => setTab('export')}>Send a picture</Button>
            <Button icon={<FileJson />} onClick={() => setTab('file')}>Send a board file</Button>
          </div>
          <p className="text-xs text-ink-3">In a meeting, share this window from your meeting app to show the board live.</p>
        </Tabs.Content>
        <Tabs.Content value="export" className="pt-4 grid gap-3 outline-none">
          <p className="text-sm text-ink-2">A picture of page {pageIdx + 1}, “{page.title}”, cropped to what is on it. Made in this browser; nothing is uploaded.</p>
          {!png && <Button variant="primary" icon={<ImageIcon />} onClick={makeImages}>Make picture</Button>}
          {err && <p className="field-error flex gap-1.5"><AlertTriangle className="w-4 h-4" />{err}</p>}
          {png && (
            <>
              <img src={png} alt={`Picture of page ${pageIdx + 1}`} className="max-h-[40dvh] w-full object-contain rounded-md border border-line bg-surface-2" />
              <div className="flex flex-wrap gap-2">
                <a className="btn btn-primary" href={png} download={`${slug(board.title)}-page-${pageIdx + 1}.png`}><Download />Save PNG</a>
                {svgUrl && <a className="btn btn-secondary" href={svgUrl} download={`${slug(board.title)}-page-${pageIdx + 1}.svg`}><Download />Save SVG</a>}
              </div>
              <p className="text-xs text-ink-3">If saving does nothing (some embedded previews block downloads), right-click the picture and choose “Save image as”. Pictures use system fonts in place of the handwriting fonts. PDF export of all pages needs the export service.</p>
            </>
          )}
        </Tabs.Content>
        <Tabs.Content value="file" className="pt-4 grid gap-4 outline-none">
          <div className="grid gap-2">
            <b className="text-sm">Save this board</b>
            <p className="text-sm text-ink-2">The whole board, every page and its backgrounds, as one file you can open on any device.</p>
            {!fileUrl
              ? <Button icon={<Download />} onClick={() => setFileUrl(blobUrl(JSON.stringify({ format: 'chalk-and-talk-board/1', ...board }, null, 1), 'application/json'))}>Prepare board file</Button>
              : <a className="btn btn-primary justify-self-start" href={fileUrl} download={`${slug(board.title)}.board.json`}><Download />Save {slug(board.title)}.board.json</a>}
          </div>
          <div className="grid gap-2 border-t border-line pt-4">
            <b className="text-sm">Open a board file</b>
            <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" aria-label="Choose a board file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
            <Button icon={<Upload />} onClick={() => fileInput.current?.click()} className="justify-self-start">Choose .board.json file</Button>
            {importMsg && <p className={cx('text-sm', importMsg.ok ? 'text-success' : 'text-danger')} role="status">{importMsg.text}</p>}
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </Dialog>
  );
}

/* ---------------- Join a meeting ---------------- */
const PROVIDERS: [RegExp, string][] = [[/(^|\.)zoom\.us$/, 'Zoom'], [/^meet\.google\.com$/, 'Google Meet'], [/(^|\.)teams\.(microsoft|live)\.com$/, 'Microsoft Teams'], [/(^|\.)webex\.com$/, 'Webex']];
export function meetingProvider(url: string): string | null {
  try { const u = new URL(url.trim()); if (u.protocol !== 'https:') return null; return PROVIDERS.find(([re]) => re.test(u.hostname))?.[1] ?? null; } catch { return null; }
}
export function MeetingDialog({ open, onOpenChange, online }: { open: boolean; onOpenChange: (o: boolean) => void; online: boolean }) {
  const [url, setUrl] = useState('');
  const provider = meetingProvider(url);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Join a meeting" description="Zoom, Google Meet, Microsoft Teams or Webex.">
      <div className="grid gap-3">
        <label className="grid gap-1"><span className="field-label">Meeting link</span>
          <input id="meet-url" className="input" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!url && !provider} aria-describedby="meet-hint" />
          <span id="meet-hint" className={cx('text-xs', url && !provider ? 'text-danger font-semibold' : 'text-ink-3')}>
            {url && !provider ? 'Paste an https link from Zoom, Google Meet, Teams or Webex.' : provider ? `${provider} link recognised.` : 'Copy it from your invitation.'}
          </span>
        </label>
        {!online && <p className="text-sm text-warning">You are offline. Joining needs the internet.</p>}
        <a className={cx('btn btn-primary', (!provider || !online) && 'pointer-events-none opacity-50')} aria-disabled={!provider || !online} href={provider ? url.trim() : undefined} target="_blank" rel="noopener noreferrer">
          <ExternalLink />{provider ? `Join in ${provider} (new tab)` : 'Join'}
        </a>
        <ol className="list-decimal pl-5 text-sm text-ink-2 grid gap-1">
          <li>The meeting opens in its own tab or app; this board stays here.</li>
          <li>In the meeting, choose <b>Share screen</b> and pick this window.</li>
          <li>Teach as usual. Press <b>Teach</b> for a clean view.</li>
        </ol>
        <p className="text-xs text-ink-3">Calls inside Chalk-and-Talk would need a meeting-provider integration; nothing is connected here.</p>
      </div>
    </Dialog>
  );
}

/* ---------------- Find on board ---------------- */
export function FindDialog({ open, onOpenChange, board, onGo }: { open: boolean; onOpenChange: (o: boolean) => void; board: Board; onGo: (pageIdx: number, id: string) => void }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const w = q.trim().toLowerCase(); if (!w) return [];
    return board.pages.flatMap((p, i) => p.elements.filter((e) => (e.type === 'text' || e.type === 'note') && e.text.toLowerCase().includes(w)).map((e) => ({ i, page: p.title, id: e.id, text: (e as { text: string }).text })));
  }, [q, board]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Find on board" description="Searches typed text and sticky notes on every page.">
      <div className="grid gap-3">
        <label className="relative block"><span className="sr-only">Find</span><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
          <input id="find-q" autoFocus className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Word or phrase" /></label>
        <ul className="grid gap-1 max-h-[40dvh] overflow-auto scroll-thin" aria-live="polite">
          {results.map((r) => <li key={r.id}><button type="button" className="w-full text-left rounded-md px-2 py-1.5 hover:bg-surface-2 text-sm" onClick={() => { onGo(r.i, r.id); onOpenChange(false); }}><b className="tabular text-ink-3 mr-2">p.{r.i + 1}</b>{" "}{r.text.slice(0, 80)}</button></li>)}
          {q.trim() && !results.length && <li className="text-sm text-ink-3">Nothing typed matches “{q}”. Handwriting is not searchable.</li>}
        </ul>
      </div>
    </Dialog>
  );
}

/* ---------------- Spotlight and shade ---------------- */
export function Spotlight({ onClose }: { onClose: () => void }) {
  const [pos, setPos] = useState({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const [r, setR] = useState(170);
  useEffect(() => { const on = (e: PointerEvent) => setPos({ x: e.clientX, y: e.clientY }); window.addEventListener('pointermove', on); return () => window.removeEventListener('pointermove', on); }, []);
  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none" style={{ zIndex: 24, background: `radial-gradient(circle ${r}px at ${pos.x}px ${pos.y}px, transparent 0 ${r - 2}px, rgba(0,0,0,0.78) ${r}px)` }} />
      <div className="fixed tray flex items-center gap-2 p-1.5 pl-3 pointer-events-auto" style={{ zIndex: 26, top: 12, left: '50%', transform: 'translateX(-50%)' }} role="group" aria-label="Spotlight">
        <span className="text-sm font-semibold">Spotlight</span>
        <input type="range" min={80} max={400} value={r} onChange={(e) => setR(Number(e.target.value))} aria-label="Spotlight size" className="w-28 accent-[var(--c-primary)]" />
        <Button size="sm" icon={<X />} onClick={onClose}>Turn off</Button>
      </div>
    </>
  );
}
export function Shade({ onClose }: { onClose: () => void }) {
  const [reveal, setReveal] = useState(0.15);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => setReveal(Math.min(0.98, Math.max(0, ev.clientY / window.innerHeight)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return (
    <div className="fixed inset-x-0 bottom-0 bg-surface-3 border-t-4 border-chalk pointer-events-auto" style={{ zIndex: 24, top: `${reveal * 100}%` }}>
      <div className="absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-2">
        <button type="button" className="tray px-4 h-10 text-sm font-semibold cursor-ns-resize touch-none" onPointerDown={drag}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') setReveal((r) => Math.min(0.98, r + 0.05)); if (e.key === 'ArrowUp') setReveal((r) => Math.max(0, r - 0.05)); }}
          aria-label="Screen shade handle. Drag down, or use the arrow keys, to reveal more.">⇕ Drag to reveal</button>
        <Button size="sm" icon={<X />} onClick={onClose}>Remove shade</Button>
      </div>
    </div>
  );
}
