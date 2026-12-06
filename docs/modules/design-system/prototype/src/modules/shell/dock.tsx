/**
 * The board dock: Select and Pan always one tap away, then the lesson categories. A category opens a
 * contextual tray with its tools and their options, so the large toolbox stays calm at rest. Insert holds
 * formats, templates, stickers, files and games; Tools holds Maths, Geometry, Science and Geography as tabs.
 */
import {
  AlignCenter, AlignLeft, AlignRight, Atom, Bold, BookOpen, Box, Calculator, Camera, ChevronDown, Circle, Clock, Compass, Dices, Earth, Eraser,
  FlaskConical, Globe, Hand, Hash, Highlighter, ImagePlus, Info, Italic, Languages, LayoutGrid, Map as MapIcon, MonitorPlay, MousePointer2,
  Orbit, PenLine, Ruler, Search, Shapes, Sigma, Sparkles, Spline, SquareDashed, StickyNote, Timer, Trash2, Triangle, Trophy, Type,
  Underline, Users, Video, Wand2, Video as Meeting, Calculator as Calc, X, Gauge, Focus, PanelTopClose,
  SquarePlus, Wrench, DraftingCompass, Table2, Network, GitFork, Workflow, RefreshCw, CalendarRange, KanbanSquare, CircleDot, Columns2, FileText,
  Presentation, HelpCircle, Vote, BarChart3, LayoutTemplate, Smile, FileUp, FileVideo, FileSpreadsheet, Link2, Disc3, SpellCheck, Minus, Plus,
  Divide, Grid3x3, AlarmClock, Waypoints, Box as BoxIcon, FlaskRound, CircuitBoard, Activity, Rocket, Globe2, Mic, Captions, FileImage,
  Brush, PaintBucket, Sparkle, History, Printer, ScreenShare, Magnet, Hand as HandIcon, SaveAll, Contrast, BookA, Pause as PauseIcon,
} from 'lucide-react';
import { inkHex, INK_SLOTS } from '../canvas-engine/surfaces';
import { useMemo, useState, type ReactNode } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import { lookFor, R as Rect, T as Txt, TEMPLATES } from '../teaching-tools/builders';
import type { FillMode, ToolId, ToolOptions } from '../canvas-engine/CanvasView';
import { SHAPE_GROUPS, ShapeIcon, type LibItem } from '../canvas-engine/shapes';
import { TEXT_FONTS, TEXT_SIZES, type InkChoice, type Surface } from '../canvas-engine/surfaces';
import { CATEGORIES, FEATURES, featuresIn, type CategoryId, type Feature } from '../../features';
import { cx, IconButton, Segmented, Toolbar, Tooltip } from '../ui';
import { InkSwatches, SIZES } from './InkOptions';
import { useT } from './store';

export const FEATURE_ICON: Record<string, ReactNode> = {
  pen: <PenLine />, highlighter: <Highlighter />, laser: <Wand2 />, eraser: <Eraser />, clear: <Trash2 />, select: <MousePointer2 />, find: <Search />,
  text: <Type />, 'text-styles': <Type />, 'text-format': <Bold />, symbols: <Sigma />, note: <StickyNote />,
  lines: <Spline />, 'shapes-2d': <Shapes />, polygons: <Shapes />, 'shapes-3d': <Box />, 'shape-style': <SquareDashed />, 'shape-transform': <MousePointer2 />,
  ruler: <Ruler />, protractor: <Gauge />, 'set-square': <Triangle />, compass: <Compass />, measure: <Ruler />, 'number-line': <Hash />, graph: <Spline />,
  calculator: <Calculator />, scientific: <Sigma />, 'solids-explorer': <Box />,
  molecules: <Atom />, periodic: <FlaskConical />, solar: <Orbit />, 'planet-3d': <Circle />, 'world-map': <MapIcon />, globe: <Earth />,
  timer: <Timer />, stopwatch: <Clock />, dice: <Dices />, picker: <Users />, points: <Trophy />, spotlight: <Focus />, shade: <PanelTopClose />,
  image: <ImagePlus />, worksheet: <BookOpen />, youtube: <Video />, search: <Globe />, translate: <Languages />,
  meeting: <Meeting />, record: <Circle />, doccam: <Camera />, present: <MonitorPlay />, copilot: <Sparkles />, toolbox: <LayoutGrid />,
  'builder-table': <Table2 />, 'builder-mindmap': <Network />, 'builder-hierarchy': <GitFork />, 'builder-process': <Workflow />, 'builder-cycle': <RefreshCw />,
  'builder-timeline': <CalendarRange />, 'builder-kanban': <KanbanSquare />, 'builder-venn': <CircleDot />, 'builder-tchart': <Columns2 />, 'builder-doc': <FileText />,
  'builder-slide': <Presentation />, 'templates-insert': <LayoutTemplate />, stickers: <Smile />, 'pdf-import': <FileUp />, 'media-file': <FileVideo />, 'csv-import': <FileSpreadsheet />,
  'web-link': <Link2 />, solver: <Sigma />, fractions: <Divide />, units: <Ruler />, stats: <BarChart3 />, hundred: <Grid3x3 />, clock: <AlarmClock />,
  triangle: <Triangle />, mensuration: <Shapes />, coordinates: <Waypoints />, nets: <BoxIcon />, molar: <FlaskRound />, lab: <CircuitBoard />, pendulum: <Activity />,
  projectile: <Rocket />, 'world-clock': <Globe2 />, quiz: <HelpCircle />, poll: <Vote />, wheel: <Disc3 />, wordguess: <SpellCheck />,
  dictation: <Mic />, captions: <Captions />, 'voice-commands': <Mic />,
  marker: <Brush />, fading: <Sparkle />, fill: <PaintBucket />, replay: <History />, 'export-pdf': <Printer />, 'screen-capture': <ScreenShare />,
  'equation-balancer': <FlaskRound />, atom: <Atom />, practice: <HelpCircle />, factors: <Grid3x3 />, sequence: <Hash />, probtree: <Dices />, written: <Calculator />, tracing: <PenLine />,
  snap: <Magnet />, 'palm-eraser': <HandIcon />, 'saved-device': <SaveAll />, 'high-contrast': <Contrast />, 'easy-read': <BookA />, 'reduce-motion': <PauseIcon />,
};
export const CATEGORY_ICON: Record<CategoryId, ReactNode> = {
  draw: <PenLine />, text: <Type />, shapes: <Shapes />, insert: <SquarePlus />, tools: <Wrench />, maths: <Calc />, geometry: <DraftingCompass />, science: <FlaskConical />, geography: <Earth />,
  classroom: <Users />, media: <ImagePlus />, live: <MonitorPlay />, pages: <LayoutGrid />, share: <Globe />, library: <BookOpen />, ai: <Sparkles />, appearance: <Info />,
};
const TOOL_OF_FEATURE: Partial<Record<string, ToolId>> = { pen: 'pen', marker: 'marker', highlighter: 'highlighter', fading: 'fading', laser: 'laser', eraser: 'eraser', fill: 'fill', text: 'text', note: 'note', measure: 'measure' };
const CATEGORY_OF_TOOL: Partial<Record<ToolId, CategoryId>> = { pen: 'draw', marker: 'draw', highlighter: 'draw', fading: 'draw', laser: 'draw', eraser: 'draw', fill: 'draw', text: 'text', note: 'text', shape: 'shapes', measure: 'tools' };
export const TOOL_TABS = CATEGORIES.filter((c) => c.group === 'tools');
export type ToolsTab = 'maths' | 'geometry' | 'science' | 'geography';
const DOCK = CATEGORIES.filter((c) => c.inDock);

type Side = 'top' | 'right' | 'bottom' | 'left';

export function Dock({ vertical, tooltipSide, tool, setTool, open, setOpen, presenting, onToolbox }: {
  vertical: boolean; tooltipSide: Side; tool: ToolId; setTool: (t: ToolId) => void;
  open: CategoryId | null; setOpen: (c: CategoryId | null) => void; presenting: boolean; onToolbox: () => void;
}) {
  const t = useT();
  const cats = presenting ? DOCK.filter((c) => c.id === 'draw') : DOCK;
  const btn = 'grid place-items-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink aria-pressed:bg-primary-soft aria-pressed:text-primary [&_svg]:w-[var(--icon)] [&_svg]:h-[var(--icon)]';
  return (
    <Toolbar label="Board dock" orientation={vertical ? 'vertical' : 'horizontal'}
      className={cx('tray flex gap-0.5 p-1.5 pointer-events-auto max-w-full max-h-full', vertical ? 'flex-col overflow-y-auto scroll-thin' : 'flex-row overflow-x-auto scroll-thin')}>
      {([['select', 'Select', 'V', <MousePointer2 key="s" />], ['hand', 'Pan', 'H', <Hand key="h" />]] as const).map(([id, label, key, icon]) => (
        <Tooltip key={id} content={label} shortcut={key} side={tooltipSide}>
          <button type="button" aria-label={label} aria-pressed={tool === id} className={btn} style={{ width: 'var(--tool)', height: 'var(--tool)' }}
            onClick={() => { setTool(id); setOpen(null); }}>{icon}</button>
        </Tooltip>
      ))}
      <span className={cx('bg-line flex-none', vertical ? 'h-px mx-1.5 my-1' : 'w-px my-1.5 mx-1')} aria-hidden="true" />
      {cats.map((c) => {
        const active = open === c.id || CATEGORY_OF_TOOL[tool] === c.id;
        return (
          <button key={c.id} type="button" aria-expanded={open === c.id} aria-pressed={active} aria-label={`${t(`cat.${c.id}` as never)}: ${c.blurb}`}
            onClick={() => {
              const next = open === c.id ? null : c.id; setOpen(next);
              if (next === 'draw' && CATEGORY_OF_TOOL[tool] !== 'draw') setTool('pen');
              if (next === 'shapes') setTool('shape');
            }}
            className={cx(btn, 'grid-rows-[auto_auto] content-center gap-0.5 px-0.5')} style={{ width: vertical ? 'calc(var(--tool) * 1.3)' : 'calc(var(--tool) * 1.45)', minHeight: 'calc(var(--tool) * 1.05)' }}>
            {CATEGORY_ICON[c.id]}
            <span className="text-[10px] leading-none font-semibold max-w-full truncate hidden sm:block" style={{ fontSize: 'calc(10px * var(--ui-scale))' }}>{t(`cat.${c.id}` as never)}</span>
          </button>
        );
      })}
      {!presenting && <>
        <span className={cx('bg-line flex-none', vertical ? 'h-px mx-1.5 my-1' : 'w-px my-1.5 mx-1')} aria-hidden="true" />
        <Tooltip content="Toolbox: every tool, searchable" side={tooltipSide}>
          <button type="button" aria-label="Open the Toolbox" className={btn} style={{ width: 'var(--tool)', height: 'var(--tool)' }} onClick={onToolbox}><LayoutGrid /></button>
        </Tooltip>
      </>}
    </Toolbar>
  );
}

/* ---------------- Category tray ---------------- */
export interface TrayProps {
  cat: CategoryId; vertical: boolean; tooltipSide: Side; onClose: () => void;
  tool: ToolId; setTool: (t: ToolId) => void; surface: Surface;
  ink: InkChoice; onInk: (c: InkChoice) => void; opts: ToolOptions;
  setOpts: (o: Partial<Omit<ToolOptions, 'color' | 'text'>> & { text?: Partial<ToolOptions['text']> }) => void;
  launch: (spec: string) => void;
  activeInstruments: string[]; activeOverlays: string[];
  editingText: boolean;
  api: BoardApi; toolsTab: ToolsTab; setToolsTab: (t: ToolsTab) => void;
}

export function CategoryTray(p: TrayProps) {
  const t = useT();
  const cat = CATEGORIES.find((c) => c.id === p.cat)!;
  return (
    <section aria-label={`${t(`cat.${p.cat}` as never)} tools`}
      className={cx('tray pointer-events-auto fade-in flex flex-col overflow-hidden', p.vertical ? (p.cat === 'insert' || p.cat === 'tools' ? 'w-[min(calc(380px*var(--ui-scale)),calc(100vw-120px))] max-h-full' : 'w-[min(calc(300px*var(--ui-scale)),calc(100vw-120px))] max-h-full') : 'w-[min(calc(560px*var(--ui-scale)),calc(100vw-24px))] max-h-[min(52dvh,520px)]')}>
      <header className="flex items-center gap-2 pl-3 pr-1.5 h-11 border-b border-line flex-none">
        <span className="text-primary [&>svg]:w-4 [&>svg]:h-4">{CATEGORY_ICON[p.cat]}</span>
        <h2 className="text-sm font-semibold flex-1 font-ui">{t(`cat.${p.cat}` as never)}</h2>
        <span className="text-xs text-ink-3 hidden sm:block truncate">{cat.blurb}</span>
        <IconButton label="Close tray" onClick={p.onClose}><X /></IconButton>
      </header>
      <div className="overflow-y-auto overflow-x-hidden scroll-thin p-3 grid gap-4 content-start min-w-0">
        {p.cat === 'draw' && <DrawTray {...p} />}
        {p.cat === 'text' && <TextTray {...p} />}
        {p.cat === 'shapes' && <ShapesTray {...p} />}
        {p.cat === 'insert' && <InsertTray {...p} />}
        {p.cat === 'tools' && <ToolsTray {...p} />}
        {!['draw', 'text', 'shapes', 'insert', 'tools'].includes(p.cat) && <FeatureTiles {...p} />}
        <Deferred cat={p.cat === 'tools' ? p.toolsTab : p.cat} />
      </div>
    </section>
  );
}

function Tile({ f, active, onClick }: { f: Feature; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cx('rounded-lg border p-2 text-left grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5 items-start min-h-target', active ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2')}>
      <span className="row-span-2 w-9 h-9 rounded-md grid place-items-center bg-surface-2 text-ink [&>svg]:w-[18px] [&>svg]:h-[18px]">{FEATURE_ICON[f.id] ?? <Sparkles />}</span>
      <span className="text-sm font-semibold leading-tight flex items-center gap-1.5 flex-wrap">{f.name}{f.status === 'integration' && <span className="badge badge-warning !text-[10px] !px-1.5">Link-out</span>}{active && <span className="badge badge-success !text-[10px] !px-1.5">On</span>}</span>
      <span className="text-xs text-ink-3 leading-snug line-clamp-2">{f.description}</span>
    </button>
  );
}

function FeatureTiles(p: TrayProps & { list?: Feature[] }) {
  const list = (p.list ?? featuresIn(p.cat)).filter((f) => f.status !== 'deferred' && f.launch);
  return (
    <div className="grid gap-2">
      {list.map((f) => {
        const spec = f.launch!;
        const active = (spec.startsWith('instrument:') && p.activeInstruments.includes(spec.slice(11))) || (spec.startsWith('overlay:') && p.activeOverlays.includes(spec.slice(8))) || (spec.startsWith('tool:') && p.tool === spec.slice(5));
        return <Tile key={f.id} f={f} active={active} onClick={() => p.launch(spec)} />;
      })}
      {p.cat === 'tools' && p.toolsTab === 'geometry' && p.tool === 'measure' && <InkSwatches surface={p.surface} ink={p.ink} onInk={p.onInk} vertical={false} tooltipSide={p.tooltipSide} />}
    </div>
  );
}

function Deferred({ cat }: { cat: CategoryId }) {
  const list = featuresIn(cat).filter((f) => f.status === 'deferred');
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  return (
    <div className="border-t border-line pt-2">
      <button type="button" className="text-xs font-semibold text-ink-3 flex items-center gap-1" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', open && 'rotate-180')} />Not available yet ({list.length})
      </button>
      {open && <ul className="grid gap-1.5 mt-2">{list.map((f) => <li key={f.id} className="text-xs"><b>{f.name}.</b> <span className="text-ink-3">{f.note}</span></li>)}</ul>}
    </div>
  );
}

function ToolButtons({ ids, p }: { ids: string[]; p: TrayProps }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {ids.map((id) => {
        const f = FEATURES.find((x) => x.id === id)!; const tool = TOOL_OF_FEATURE[id];
        const on = tool ? p.tool === tool : false;
        return (
          <Tooltip key={id} content={f.description} side={p.tooltipSide}>
            <button type="button" aria-pressed={on} onClick={() => p.launch(f.launch!)}
              className={cx('rounded-lg grid justify-items-center gap-1 py-2 text-xs font-semibold [&>svg]:w-[var(--icon)] [&>svg]:h-[var(--icon)]', on ? 'bg-primary-soft text-primary' : id === 'clear' ? 'text-danger hover:bg-danger-soft' : 'hover:bg-surface-2')}>
              {FEATURE_ICON[id]}{f.name.replace(' page', '')}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

function WidthPicker({ p }: { p: TrayProps }) {
  return (
    <div role="radiogroup" aria-label="Width" className="flex gap-1">
      {SIZES.map((s) => (
        <button key={s.name} type="button" role="radio" aria-checked={p.opts.size === s.v} aria-label={`${s.name} width`} onClick={() => p.setOpts({ size: s.v })}
          className={cx('grid place-items-center rounded-md flex-1', p.opts.size === s.v ? 'bg-primary-soft' : 'hover:bg-surface-2')} style={{ height: 'calc(var(--tool) * 0.8)' }}>
          <span className="block rounded-full bg-ink" style={{ width: Math.min(22, s.v * 1.3 + 2), height: Math.min(22, s.v * 1.3 + 2) }} />
        </button>
      ))}
    </div>
  );
}

const ERASER_SIZES = [{ label: 'Small', v: 7 }, { label: 'Medium', v: 14 }, { label: 'Big', v: 32 }];
function DrawTray(p: TrayProps) {
  const inking = p.tool === 'pen' || p.tool === 'marker' || p.tool === 'highlighter' || p.tool === 'fading';
  return (
    <>
      <ToolButtons ids={['pen', 'marker', 'highlighter', 'fading', 'laser', 'eraser', 'fill']} p={p} />
      {(inking || p.tool === 'fill') && <div className="grid gap-1.5"><span className="eyebrow">Colour</span><InkSwatches surface={p.surface} ink={p.ink} onInk={p.onInk} vertical={false} tooltipSide={p.tooltipSide} /></div>}
      {inking && <div className="grid gap-1.5"><span className="eyebrow">Width</span><WidthPicker p={p} /></div>}
      {(p.tool === 'pen' || p.tool === 'marker') && (
        <div className="grid gap-1.5 border-t border-line pt-3">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={!!p.opts.color2}
            onChange={(e) => p.setOpts({ color2: e.target.checked ? inkHex({ kind: 'slot', slot: 'red' }, p.surface) : null })} />Two-colour pen</label>
          <p className="text-xs text-ink-3">Turn the stylus round (or hold its eraser button) to write in a second colour. When this is off, that end rubs out.</p>
          {p.opts.color2 && (
            <div role="radiogroup" aria-label="Second colour" className="flex flex-wrap gap-1.5">
              {INK_SLOTS.map((sl) => { const hex = inkHex({ kind: 'slot', slot: sl.id }, p.surface); return (
                <button key={sl.id} type="button" role="radio" aria-checked={p.opts.color2 === hex} aria-label={`Second colour ${sl.id === 'default' ? 'default ink' : sl.name}`} onClick={() => p.setOpts({ color2: hex })}
                  className={cx('w-8 h-8 rounded-full border-2', p.opts.color2 === hex ? 'border-primary ring-2 ring-[var(--c-primary-soft)]' : 'border-line')} style={{ background: hex }} />
              ); })}
            </div>
          )}
        </div>
      )}
      {p.tool === 'fading' && <p className="text-xs text-ink-3">Fading ink stays for about three seconds, then disappears. It is never saved, so you can explain without clearing up.</p>}
      {p.tool === 'laser' && <p className="text-xs text-ink-3">The laser trail fades after a second and is never saved.</p>}
      {p.tool === 'fill' && <p className="text-xs text-ink-3">Tap a shape, 3D solid or sticky note to fill it with this colour. Choose Tint in the Shapes tray for a light fill.</p>}
      {p.tool === 'eraser' && (
        <div className="grid gap-2">
          <div className="grid gap-1.5"><span className="eyebrow">Eraser size</span>
            <div role="radiogroup" aria-label="Eraser size" className="grid grid-cols-3 gap-1">
              {ERASER_SIZES.map((z) => (
                <button key={z.v} type="button" role="radio" aria-checked={(p.opts.eraserSize ?? 14) === z.v} onClick={() => p.setOpts({ eraserSize: z.v })}
                  className={cx('rounded-md py-2 text-xs font-semibold flex items-center justify-center gap-1.5', (p.opts.eraserSize ?? 14) === z.v ? 'bg-primary-soft text-primary' : 'bg-surface-2 hover:bg-surface-3')}>
                  <span className="rounded-full border-2 border-current" style={{ width: z.v * 0.8 + 6, height: z.v * 0.8 + 6 }} aria-hidden="true" />{z.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5"><span className="eyebrow">Remove all on this page</span>
            <div className="grid grid-cols-3 gap-1">
              {([['remove-drawing', 'Drawing'], ['remove-text', 'Text'], ['remove-shapes', 'Shapes']] as const).map(([a, l]) => <button key={a} type="button" className="btn btn-secondary btn-sm" onClick={() => p.launch(`action:${a}`)}>{l}</button>)}
            </div>
          </div>
          <p className="text-xs text-ink-3">The eraser removes whole strokes and items. On touch screens, rubbing with the side of your hand also erases (Settings).</p>
        </div>
      )}
      <button type="button" className="btn btn-ghost btn-sm justify-self-start text-danger" onClick={() => p.launch('action:clear')}><Trash2 />Clear page…</button>
    </>
  );
}

const SYMBOLS = ['√', 'π', '±', '×', '÷', '≤', '≥', '≠', '≈', '∞', '°', '²', '³', '½', '¼', '¾', 'θ', 'α', 'β', 'Δ', 'Σ', '∫', '→', '⇌', '∠', '⊥', '∥', '≅', 'µ', 'Ω'];
function insertSymbol(s: string) {
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement) { document.execCommand('insertText', false, s); return true; }
  return false;
}
const NOTE_PAPERS = [['Yellow', '#fde68a'], ['Pink', '#fbcfe8'], ['Green', '#bbf7d0'], ['Blue', '#bfdbfe']] as const;

function TextTray(p: TrayProps) {
  const [hint, setHint] = useState(false);
  const tx = p.opts.text;
  return (
    <>
      <ToolButtons ids={['text', 'note']} p={p} />
      <button type="button" className="btn btn-secondary btn-sm justify-self-start" onClick={() => p.launch('voice:dictate')}><Mic />Dictate: speak to type</button>
      {p.tool === 'note' ? (
        <div className="grid gap-1.5"><span className="eyebrow">Note colour</span>
          <div className="flex gap-2">{NOTE_PAPERS.map(([n, c]) => <button key={c} type="button" aria-label={`${n} note`} aria-pressed={p.opts.notePaper === c} onClick={() => p.setOpts({ notePaper: c })} className={cx('w-10 h-10 rounded-md border-2', p.opts.notePaper === c ? 'border-primary' : 'border-transparent')} style={{ background: c }} />)}</div>
          <p className="text-xs text-ink-3">Click the board to add a note. Double-click a note to edit it.</p>
        </div>
      ) : <>
        {p.editingText && <span className="badge badge-primary justify-self-start">Editing the selected text</span>}
        <div role="radiogroup" aria-label="Text style" className="grid grid-cols-3 gap-1.5">
          {TEXT_FONTS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={tx.font === f.id} onClick={() => p.setOpts({ text: { font: f.id } })}
              className={cx('rounded-md px-2 py-1.5 text-left border', tx.font === f.id ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2')}>
              <span className="block text-xl leading-tight" style={{ fontFamily: f.family }}>Aa</span><span className="text-[11px] font-semibold text-ink-2">{f.label}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Segmented label="Text size" value={String(tx.size)} onChange={(v) => p.setOpts({ text: { size: Number(v) } })} options={TEXT_SIZES.map((s) => ({ value: String(s.v), label: s.name[0]! === 'H' ? 'XL' : s.name[0]! }))} />
          <span className="w-px h-6 bg-line" aria-hidden="true" />
          {([['bold', 'Bold', <Bold key="b" />], ['italic', 'Italic', <Italic key="i" />], ['underline', 'Underline', <Underline key="u" />]] as const).map(([k, label, icon]) => (
            <IconButton key={k} label={label} active={tx[k]} aria-pressed={tx[k]} onClick={() => p.setOpts({ text: { [k]: !tx[k] } })}>{icon}</IconButton>
          ))}
          <span className="w-px h-6 bg-line" aria-hidden="true" />
          {([['left', 'Align left', <AlignLeft key="l" />], ['center', 'Centre', <AlignCenter key="c" />], ['right', 'Align right', <AlignRight key="r" />]] as const).map(([v, label, icon]) => (
            <IconButton key={v} label={label} active={tx.align === v} aria-pressed={tx.align === v} onClick={() => p.setOpts({ text: { align: v } })}>{icon}</IconButton>
          ))}
        </div>
        <div className="grid gap-1.5"><span className="eyebrow">Colour</span><InkSwatches surface={p.surface} ink={p.ink} onInk={p.onInk} vertical={false} tooltipSide={p.tooltipSide} /></div>
        <div className="grid gap-1.5">
          <span className="eyebrow">Symbols</span>
          <div className="grid grid-cols-10 gap-1">
            {SYMBOLS.map((s) => (
              <button key={s} type="button" aria-label={`Insert ${s}`} className="h-8 rounded-sm hover:bg-surface-2 font-mono text-base"
                onMouseDown={(e) => e.preventDefault()} onClick={() => { if (!insertSymbol(s)) setHint(true); }}>{s}</button>
            ))}
          </div>
          {hint && <p className="text-xs text-ink-3">Click the board to start typing, then tap a symbol to insert it.</p>}
        </div>
      </>}
    </>
  );
}

function ShapesTray(p: TrayProps) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => SHAPE_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => (i.label + ' ' + (i.keywords ?? '')).toLowerCase().includes(q.toLowerCase())) })).filter((g) => g.items.length), [q]);
  const pick = (it: LibItem) => { p.setOpts({ shapeItem: it }); p.setTool('shape'); };
  return (
    <>
      <label className="relative block"><span className="sr-only">Search shapes</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
        <input id="shape-search" className="input pl-9" placeholder={`Search ${SHAPE_GROUPS.reduce((n, g) => n + g.items.length, 0)} shapes`} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {groups.map((g) => (
        <div key={g.id} className="grid gap-1.5">
          <span className="eyebrow">{g.label}</span>
          <div className="grid grid-cols-6 gap-1">
            {g.items.map((it) => (
              <Tooltip key={it.id} content={it.label} side="top">
                <button type="button" aria-label={it.label} aria-pressed={p.tool === 'shape' && p.opts.shapeItem.id === it.id} onClick={() => pick(it)}
                  className={cx('grid place-items-center rounded-md aspect-square text-ink', p.tool === 'shape' && p.opts.shapeItem.id === it.id ? 'bg-primary-soft text-primary ring-1 ring-[var(--c-primary)]' : 'hover:bg-surface-2')}>
                  <ShapeIcon item={it} size={26} />
                </button>
              </Tooltip>
            ))}
          </div>
        </div>
      ))}
      {!groups.length && <p className="text-sm text-ink-3">No shapes match “{q}”.</p>}
      <div className="grid gap-2 border-t border-line pt-3">
        <span className="text-xs text-ink-3">Drag on the page to size it, or tap to place. Then resize or rotate with the handles.</span>
        <div className="flex flex-wrap gap-2 items-center">
          <Segmented<FillMode> label="Fill" value={p.opts.fill} onChange={(v) => p.setOpts({ fill: v })} options={[{ value: 'none', label: 'Outline' }, { value: 'tint', label: 'Tint' }, { value: 'solid', label: 'Solid' }]} />
          <button type="button" className={cx('btn btn-sm', p.opts.dash ? 'bg-primary-soft text-primary' : 'btn-ghost')} aria-pressed={p.opts.dash} onClick={() => p.setOpts({ dash: !p.opts.dash })}><SquareDashed />Dashed</button>
        </div>
        <InkSwatches surface={p.surface} ink={p.ink} onInk={p.onInk} vertical={false} tooltipSide={p.tooltipSide} />
        <WidthPicker p={p} />
      </div>
    </>
  );
}

/* ---------------- Insert tray ---------------- */
type InsertSection = 'formats' | 'templates' | 'stickers' | 'files' | 'games';
let lastInsert: InsertSection = 'formats';
const FORMAT_TILES = ['builder-mindmap', 'builder-hierarchy', 'builder-process', 'builder-cycle', 'builder-timeline', 'builder-kanban', 'builder-venn', 'builder-tchart', 'builder-doc', 'builder-slide', 'quiz', 'poll', 'stats'];
const EMOJI: [string, string[]][] = [
  ['Reactions', ['👍', '👏', '🎉', '⭐', '🌟', '💯', '✅', '❌', '❓', '❗', '💡', '🔥']],
  ['Faces', ['😀', '😊', '🤔', '😮', '😎', '🥳', '🤩', '🙂', '😕', '😢', '😴', '🤯']],
  ['School', ['📚', '✏️', '📐', '📏', '🧮', '🔬', '🧪', '🌍', '🎨', '🎵', '💻', '🏆']],
  ['Nature', ['🌱', '🌳', '🌸', '☀️', '🌧️', '❄️', '🌈', '🐝', '🦋', '🐘', '🐟', '🌙']],
  ['Signs', ['➡️', '⬅️', '⬆️', '⬇️', '🔁', '➕', '➖', '✖️', '➗', '🟰', '⚠️', '♻️']],
];
const STAMPS = ['Well done!', 'Great effort', 'Star work', 'Check again', 'Homework', 'Important'];

function SmallTile({ id, p, label }: { id: string; p: TrayProps; label?: string }) {
  const f = FEATURES.find((x) => x.id === id); if (!f?.launch) return null;
  return (
    <Tooltip content={f.description} side="top">
      <button type="button" onClick={() => p.launch(f.launch!)} className="rounded-lg border border-line hover:bg-surface-2 grid justify-items-center content-center gap-1 py-2.5 px-1 text-xs font-semibold text-center leading-tight min-h-target [&>svg]:w-5 [&>svg]:h-5">
        {FEATURE_ICON[id] ?? <Sparkles />}{label ?? f.name}
      </button>
    </Tooltip>
  );
}

function InsertTray(p: TrayProps) {
  const [sec, setSec] = useState<InsertSection>(lastInsert);
  const [rows, setRows] = useState(4), [cols, setCols] = useState(4);
  const go = (x: InsertSection) => { lastInsert = x; setSec(x); };
  const look = lookFor(p.api.ink, p.api.surface);
  const stamp = (label: string, i: number) => { const c = look.palette[i % look.palette.length]!; const w = label.length * 17 + 56; return [Rect(0, 0, w, 64, c, { shape: 'rounded', fill: look.tint(c), strokeWidth: 4 }), Txt(label, w / 2, 43, 30, c, { align: 'center', bold: true, font: 'print' })]; };
  return (
    <>
      <div role="tablist" aria-label="Insert" className="flex flex-wrap gap-1">
        {([['formats', 'Formats'], ['templates', 'Templates'], ['stickers', 'Stickers'], ['files', 'Files & web'], ['games', 'Games']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => go(k)} className={cx('btn btn-sm', sec === k ? 'bg-primary-soft text-primary' : 'btn-ghost')}>{l}</button>
        ))}
      </div>
      {sec === 'formats' && (<>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
          <span className="w-9 h-9 rounded-md grid place-items-center bg-surface-2 [&>svg]:w-[18px] [&>svg]:h-[18px]"><Table2 /></span>
          <span className="text-sm font-semibold">Table</span>
          <span className="ml-auto flex items-center gap-1 text-sm tabular">
            <IconButton label="Fewer rows" onClick={() => setRows(Math.max(1, rows - 1))}><Minus /></IconButton><span aria-label={`${rows} rows`}>{rows}</span><IconButton label="More rows" onClick={() => setRows(Math.min(20, rows + 1))}><Plus /></IconButton>
            <span className="text-ink-3">×</span>
            <IconButton label="Fewer columns" onClick={() => setCols(Math.max(1, cols - 1))}><Minus /></IconButton><span aria-label={`${cols} columns`}>{cols}</span><IconButton label="More columns" onClick={() => setCols(Math.min(10, cols + 1))}><Plus /></IconButton>
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => p.launch(`widget:builder:table:${rows}x${cols}`)}>Insert</button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">{FORMAT_TILES.map((id) => <SmallTile key={id} id={id} p={p} label={id === 'stats' ? 'Chart' : undefined} />)}</div>
        <p className="text-xs text-ink-3">Each format is built from ordinary shapes, lines and text, so every part stays editable after it is placed.</p>
      </>)}
      {sec === 'templates' && (
        <div className="grid gap-1.5">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" onClick={() => p.api.place(t.build(look), t.name)} className="rounded-lg border border-line hover:bg-surface-2 p-2 text-left grid grid-cols-[auto_1fr] gap-x-2.5 items-center">
              <span className="row-span-2 w-9 h-9 rounded-md grid place-items-center bg-surface-2 [&>svg]:w-[18px] [&>svg]:h-[18px]"><LayoutTemplate /></span>
              <span className="text-sm font-semibold">{t.name}</span><span className="text-xs text-ink-3">{t.description}</span>
            </button>
          ))}
          <p className="text-xs text-ink-3">Templates go on the current page. Whole-board lesson templates are on the Boards screen.</p>
        </div>
      )}
      {sec === 'stickers' && (<>
        {EMOJI.map(([g, list]) => (
          <div key={g} className="grid gap-1"><span className="eyebrow">{g}</span>
            <div className="grid grid-cols-6 gap-1">{list.map((e) => <button key={e} type="button" aria-label={`Add ${e}`} className="h-10 rounded-md hover:bg-surface-2 text-2xl" onClick={() => p.api.place([Txt(e, 0, 80, 80, p.api.ink)], 'Sticker')}>{e}</button>)}</div>
          </div>
        ))}
        <div className="grid gap-1"><span className="eyebrow">Stamps</span>
          <div className="flex flex-wrap gap-1.5">{STAMPS.map((st, i) => <button key={st} type="button" className="badge !text-xs hover:bg-surface-3 cursor-pointer" onClick={() => p.api.place(stamp(st, i), 'Stamp')}>{st}</button>)}</div>
        </div>
      </>)}
      {sec === 'files' && (<>
        <div className="grid grid-cols-2 gap-1.5">
          {([['image', 'Picture', <FileImage key="i" />], ['pdf-import', 'PDF', <FileUp key="p" />], ['media-file', 'Video or sound', <FileVideo key="v" />], ['csv-import', 'Spreadsheet (CSV)', <FileSpreadsheet key="c" />], ['web-link', 'Web link', <Link2 key="w" />], ['youtube', 'YouTube video', <Video key="y" />]] as const).map(([id, label, icon]) => {
            const f = FEATURES.find((x) => x.id === id)!;
            return <button key={id} type="button" onClick={() => p.launch(f.launch!)} className="rounded-lg border border-line hover:bg-surface-2 p-2.5 flex items-center gap-2 text-sm font-semibold text-left [&>svg]:w-[18px] [&>svg]:h-[18px] [&>svg]:flex-none">{icon}{label}</button>;
          })}
        </div>
        <p className="text-xs text-ink-3"><b>Word, Excel and PowerPoint:</b> not available yet (they need a conversion service). Save them as PDF, or as CSV for a table, and insert that instead.</p>
        <p className="text-xs text-ink-3">Files open in this browser only and are not uploaded.</p>
      </>)}
      {sec === 'games' && (
        <div className="grid grid-cols-3 gap-1.5">{['wheel', 'wordguess', 'quiz', 'poll', 'dice', 'picker', 'points', 'timer'].map((id) => <SmallTile key={id} id={id} p={p} />)}</div>
      )}
    </>
  );
}

/* ---------------- Tools tray: Maths, Geometry, Science, Geography ---------------- */
function ToolsTray(p: TrayProps) {
  const t = useT();
  const [q, setQ] = useState('');
  const hits = useMemo(() => (q.trim() ? FEATURES.filter((f) => TOOL_TABS.some((c) => c.id === f.category) && f.status !== 'deferred' && f.launch && `${f.name} ${f.description} ${f.keywords ?? ''}`.toLowerCase().includes(q.toLowerCase())) : null), [q]);
  return (
    <>
      <label className="relative block"><span className="sr-only">Search tools</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
        <input id="tools-search" className="input pl-9" placeholder="Search maths, geometry, science and geography" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {hits ? (hits.length ? <FeatureTiles {...p} list={hits} /> : <p className="text-sm text-ink-3">No tools match “{q}”.</p>) : (<>
        <div role="tablist" aria-label="Subject" className="grid grid-cols-4 gap-1 rounded-md bg-surface-2 p-1">
          {TOOL_TABS.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={p.toolsTab === c.id} onClick={() => p.setToolsTab(c.id as ToolsTab)}
              className={cx('rounded-sm py-1.5 text-xs font-semibold grid justify-items-center gap-0.5 [&>svg]:w-4 [&>svg]:h-4', p.toolsTab === c.id ? 'bg-surface shadow-sm text-primary' : 'text-ink-2 hover:text-ink')}>
              {CATEGORY_ICON[c.id]}{t(`cat.${c.id}` as never)}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-3">{TOOL_TABS.find((c) => c.id === p.toolsTab)?.blurb}</p>
        <FeatureTiles {...p} list={featuresIn(p.toolsTab)} />
      </>)}
    </>
  );
}
