/**
 * Design review: the approval checkpoint package. Token values and contrast ratios are read
 * from tokens.css at build time, so this page cannot drift from the real tokens.
 */
import {
  AlertTriangle, ArrowRight, Bell, BookOpen, Check, ChevronDown, Clock, Hand, Inbox, LayoutGrid, Library, MonitorPlay, PenLine, Plus, Search, Settings, Sparkles, Trash2, Wrench,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import tokensCss from '../ui/tokens.css?raw';
import { Button, cx, Dialog, EmptyState, IconButton, Menu, Panel, ProtoTag, Segmented, Switch, Tabs, Toolbar, useToast } from '../ui';
import { CanvasReviewSection } from './CanvasReviewSection';
import { FeaturesReviewSection } from './FeaturesReviewSection';
import { useNav } from './store';

/* ---------- token parsing + contrast ---------- */
function block(selectorStart: string): Record<string, string> {
  const i = tokensCss.indexOf(selectorStart); if (i < 0) return {};
  const open = tokensCss.indexOf('{', i); const close = tokensCss.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const m of tokensCss.slice(open + 1, close).matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}
const LIGHT = block(':root {');
const THEMES = {
  Light: LIGHT,
  Dark: { ...LIGHT, ...block(":root[data-cat-theme='dark']") },
};
function lum(hex: string) {
  const h = hex.replace('#', ''); if (h.length !== 6) return NaN;
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string) { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); }

const PAIRS: { fg: string; bg: string; label: string; min: number }[] = [
  { fg: 'c-ink', bg: 'c-surface', label: 'Body text on surface', min: 4.5 },
  { fg: 'c-ink-2', bg: 'c-surface', label: 'Secondary text on surface', min: 4.5 },
  { fg: 'c-ink-3', bg: 'c-surface', label: 'Meta text on surface', min: 4.5 },
  { fg: 'c-ink-3', bg: 'c-bg', label: 'Meta text on app ground', min: 4.5 },
  { fg: 'c-ink-2', bg: 'c-surface-2', label: 'Secondary text on hover fill', min: 4.5 },
  { fg: 'c-on-primary', bg: 'c-primary', label: 'Primary button label', min: 4.5 },
  { fg: 'c-primary', bg: 'c-primary-soft', label: 'Active tool icon on selected fill', min: 3 },
  { fg: 'c-primary', bg: 'c-surface', label: 'Primary as text/link', min: 4.5 },
  { fg: 'c-danger', bg: 'c-surface', label: 'Error text', min: 4.5 },
  { fg: 'c-warning', bg: 'c-warning-soft', label: 'Warning badge', min: 4.5 },
  { fg: 'c-line-strong', bg: 'c-surface', label: 'Input border (non-text)', min: 3 },
  { fg: 'c-focus', bg: 'c-surface', label: 'Focus ring (non-text)', min: 3 },
];
export const CONTRAST_RESULTS = Object.entries(THEMES).flatMap(([theme, t]) => PAIRS.map((p) => ({ theme, ...p, ratio: contrast(t[p.fg] ?? '', t[p.bg] ?? '') })));

const SECTIONS = [
  ['features', 'Features and organisation'], ['direction', 'Direction'], ['canvas', 'Appearance and canvas'], ['tokens', 'Tokens'], ['components', 'Components'], ['screens', 'Screens'],
  ['responsive', 'Responsive'], ['input', 'Touch and stylus'], ['architecture', 'Architecture map'], ['decisions', 'Decisions needed'],
] as const;

function Section({ id, title, lead, children }: { id: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section id={`sec-${id}`} aria-labelledby={`h-${id}`} className="grid gap-5 scroll-mt-6">
      <div className="grid gap-1.5"><h2 id={`h-${id}`} className="text-2xl">{title}</h2>{lead && <p className="text-ink-2 text-sm" style={{ maxWidth: '72ch' }}>{lead}</p>}</div>
      {children}
    </section>
  );
}

export function DesignReview({ section }: { section?: string }) {
  const go = useNav();
  useEffect(() => { if (section) document.getElementById(`sec-${section}`)?.scrollIntoView({ behavior: 'smooth' }); }, [section]);
  const failing = CONTRAST_RESULTS.filter((r) => r.ratio < r.min);
  return (
    <div className="grid lg:grid-cols-[180px_minmax(0,1fr)] gap-10 pb-16">
      <nav aria-label="Review sections" className="hidden lg:block">
        <ol className="sticky top-6 grid gap-0.5 text-sm">
          {SECTIONS.map(([id, label]) => (
            <li key={id}><a href={`#review-${id}`} className={cx('block px-2.5 py-1.5 rounded-sm hover:bg-surface-2', section === id ? 'text-primary font-semibold bg-primary-soft' : 'text-ink-2')}>{label}</a></li>
          ))}
        </ol>
      </nav>
      <div className="grid gap-14 min-w-0">
        <header className="grid gap-3">
          <div className="flex items-center gap-2 flex-wrap"><span className="badge badge-chalk">Approval checkpoint</span><span className="badge">Final consolidated prototype · 2026-11-22</span></div>
          <h1 className="text-4xl">Design review</h1>
          <p className="text-ink-2" style={{ maxWidth: '68ch' }}>
            The visual identity and interaction design of Chalk-and-Talk Canvas, ready for product owner approval before the production frontend (A1-T2 onward) is built.
            Every screen in this prototype is clickable, and all content is fictional sample data.
          </p>
        </header>

        <Section id="features" title="Features and organisation" lead="The full toolbox, organised so a large set of tools still feels simple: eight trays in the dock (Insert and Tools among them), everything searchable, and an honest status for each feature.">
          <FeaturesReviewSection />
        </Section>

        {/* ---------------- Direction ---------------- */}
        <Section id="direction" title="Design direction" lead="Three directions were explored against the product's hardest constraint: lesson content must stay readable from the back of a classroom on a low-power panel, while the same app has to feel fast and calm on a laptop.">
          <div className="grid md:grid-cols-3 gap-4">
            <DirectionCard name="Ledger" tag="Professional productivity" verdict="Borrowed for library and list density"
              preview={<LedgerPreview />}
              pros={['Dense, efficient lists and tables', 'Familiar to staff who use office suites']}
              cons={['32 px controls are hard to hit on a panel', 'Top menu bars sit out of reach when standing at a board', 'Indistinguishable from any SaaS tool']} />
            <DirectionCard name="Assembly" tag="Premium interactive classroom" verdict="Borrowed for touch targets and teach mode"
              preview={<AssemblyPreview />}
              pros={['Large targets suit touch and distance', 'Energetic, approachable for younger classes']}
              cons={['Colourful chrome competes with the lesson', 'Feels juvenile for secondary and adult learners', 'Heavy visuals hurt weak GPUs']} />
            <DirectionCard name="Slate" tag="Minimal canvas, educational identity" verdict="Recommended" recommended
              preview={<SlatePreview />}
              pros={['The board owns the screen; chrome floats in quiet trays', 'Classroom vocabulary: paper, chalk, slate, ink', 'Paper, Graphite and Chalkboard pages, independent of light or dark', 'Scales from laptop density to panel reach']}
              cons={['Needs discipline: every new control must earn a tray slot', 'Discoverability relies on good tooltips and shortcuts']} />
          </div>
          <div className="card p-5 grid gap-3 border-primary" style={{ borderWidth: 2 }}>
            <h3 className="text-lg">Recommendation: Slate, with Assembly's reach and Ledger's density where they fit</h3>
            <ul className="grid gap-2 text-sm text-ink-2" style={{ maxWidth: '76ch' }}>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success flex-none mt-0.5" /><span><b className="text-ink">The board is the product.</b> Teachers spend most of a lesson on the canvas, so the UI recedes into floating trays around the edges, and lesson content always owns the centre.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success flex-none mt-0.5" /><span><b className="text-ink">One system, three densities.</b> The same components switch between laptop (36 px targets), tablet (44 px) and panel (56 px), without forking layouts.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success flex-none mt-0.5" /><span><b className="text-ink">Educational, not childish.</b> Identity comes from classroom materials (slate green, chalk yellow, paper, graphite) and from Atkinson Hyperlegible, a typeface designed for low-vision readers. It does not rely on cartoon colour.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success flex-none mt-0.5" /><span><b className="text-ink">Honest by design.</b> Unfinished and unavailable states (no AI provider, no catalogue source) are designed as first-class screens, as CLAUDE.md requires.</span></li>
            </ul>
          </div>
        </Section>

        {/* ---------------- Appearance and canvas ---------------- */}
        <Section id="canvas" title="Appearance, canvas and writing" lead="Revision requested on 2026-11-22: independent app appearance and page background, surface-aware ink, cursive typed text and natural handwriting. These are shown for review and are not yet visually final.">
          <CanvasReviewSection />
        </Section>

        {/* ---------------- Tokens ---------------- */}
        <Section id="tokens" title="Design tokens" lead={<>CSS variables in <code className="font-mono text-xs">tokens.css</code>, mapped to Tailwind utilities by a preset. Themes and density switch at runtime with no rebuild. The values below are read from that file.</>}>
          <TokenColors />
          <div className={cx('card p-4 grid gap-3', failing.length ? 'border-danger' : '')}>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-md font-ui font-semibold flex-1">WCAG 2.2 AA contrast, all three themes</h3>
              {failing.length === 0 ? <span className="badge badge-success"><Check />{CONTRAST_RESULTS.length} of {CONTRAST_RESULTS.length} pairs pass</span>
                : <span className="badge badge-danger"><AlertTriangle />{failing.length} pairs fail</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular min-w-[560px]">
                <thead><tr className="text-left text-xs text-ink-3"><th className="py-1.5 font-semibold">Pair</th><th className="font-semibold">Needs</th>{Object.keys(THEMES).map((t) => <th key={t} className="font-semibold">{t}</th>)}</tr></thead>
                <tbody>
                  {PAIRS.map((p) => (
                    <tr key={p.label} className="border-t border-line">
                      <td className="py-1.5 pr-3">{p.label}</td><td className="text-ink-3">{p.min}:1</td>
                      {Object.keys(THEMES).map((t) => { const r = CONTRAST_RESULTS.find((x) => x.theme === t && x.label === p.label)!; return (
                        <td key={t} className={cx('font-mono text-xs', r.ratio >= r.min ? 'text-success' : 'text-danger font-bold')}>{r.ratio.toFixed(1)}:1 {r.ratio >= r.min ? '✓' : '✗'}</td>
                      ); })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <TypeScale />
          <div className="grid md:grid-cols-2 gap-4">
            <SpacingRadius />
            <ShadowsMotion />
          </div>
          <DensityTable />
        </Section>

        {/* ---------------- Components ---------------- */}
        <Section id="components" title="Component inventory" lead="Each primitive below is live and keyboard-operable. Production versions are built on Radix (ADR-011) inside @cat/ui; feature packages compose them and never style their own.">
          <ComponentGallery />
          <InventoryTable />
        </Section>

        {/* ---------------- Screens ---------------- */}
        <Section id="screens" title="Screens" lead="The five experiences. Each one opens in the prototype.">
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <ScreenCard n="1" title="Home dashboard" body="Up next lesson, quick-start page templates, and searchable boards with rename and delete." onOpen={() => go({ name: 'home' })} />
            <ScreenCard n="2" title="Canvas workspace" body="Floating tool tray with ink options, page navigator, zoom, a single right-hand panel slot, and Teach mode." onOpen={() => go({ name: 'board', id: 'b-fractions' })} />
            <ScreenCard n="3" title="Teaching tools" body="A catalogue grouped by purpose. The ruler snaps ink to its edge, the protractor gives a live readout, and the timer stays accurate." onOpen={() => go({ name: 'board', id: 'b-angles' })} hint="Open Tools in the board" />
            <ScreenCard n="4" title="Curriculum and PDF reader" body="Course outline, lesson plan, the honest empty catalogue, and a reader with page-range insert." onOpen={() => go({ name: 'library', lessonId: 'l-2-3' })} />
            <ScreenCard n="5" title="Teaching Copilot" body="A context chip shows what is sent. Changes arrive as previewable proposals, and there are designed states for off and error." onOpen={() => go({ name: 'board', id: 'b-fractions' })} hint="Open Copilot in the board" />
          </div>
          <div className="card p-4 grid gap-2 text-sm">
            <h3 className="text-md font-ui font-semibold">Suggested walkthrough (about 5 minutes)</h3>
            <ol className="list-decimal pl-5 grid gap-1 text-ink-2">
              <li>Home → <b>New board</b> → pick <i>Squared</i> → <b>Create and open</b>. Draw with the pen, change colour, then undo.</li>
              <li>Open <b>Tools</b> → <b>Ruler</b>. Start a stroke on its top edge: the line locks straight. Rotate it with the round handle.</li>
              <li>Open the <i>Equivalent fractions</i> board → <b>Copilot</b> → <i>Worked example on the board</i> → <b>Preview on board</b> → <b>Add to board</b>, then press Ctrl Z.</li>
              <li><b>Lesson</b> → worksheet <b>Open</b> → tick pages 1 to 3 → <b>Insert 3 pages</b>.</li>
              <li>On a board, open the brush button (Page background) and switch to <i>Chalkboard</i>: everything already written keeps its colour, and new ink uses warm white.</li>
              <li>Choose the Text tool (T), pick <i>Cursive</i>, type a line, then select it (V) and change its size or alignment.</li>
              <li>In the board's More menu (⋯), switch the app between Light, Dark and Auto: the page itself does not change. Then press <b>Teach</b> and try <i>Panel</i> density in Prototype settings.</li>
            </ol>
          </div>
        </Section>

        {/* ---------------- Responsive ---------------- */}
        <Section id="responsive" title="Responsive behaviour" lead="Layouts change by device role, not just by width: what a teacher can reach and see from where they stand.">
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <DeviceCard title="Laptop and desktop" range="1024–1599 px, mouse or trackpad" diagram="laptop"
              points={['Tool tray on the left, ink options beside it', 'Actions top right; panel docks right (380 px)', 'Zoom and pages bottom centre', 'Full keyboard shortcuts']} />
            <DeviceCard title="Tablet" range="640–1023 px, touch and pen" diagram="tablet"
              points={['Tool tray moves to the bottom edge, within thumb reach', 'Panels open as bottom sheets (78% height)', '44 px targets; labels collapse to icons', 'Draw with stylus only: fingers pan and pinch']} />
            <DeviceCard title="Interactive flat panel" range="≥ 1600 px with a coarse pointer" diagram="panel"
              points={['56 px targets, type scaled ×1.25', 'Every action moves into the lower reach zone', 'Panels start at 28% height so they can be reached from the floor', 'Tray can sit left or right for the teacher’s side']} />
            <DeviceCard title="Phone" range="< 640 px" diagram="phone"
              points={['Home and library are fully usable', 'Board: compact bottom tray, panels as sheets', 'Panel toggles move into the More menu', 'Intended for review and small edits, not delivery']} />
          </div>
          <div className="card p-4 overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="text-left text-xs text-ink-3"><th className="py-1.5 font-semibold">Region</th><th className="font-semibold">Laptop</th><th className="font-semibold">Tablet</th><th className="font-semibold">Flat panel</th><th className="font-semibold">Phone</th></tr></thead>
              <tbody className="[&_td]:py-2 [&_td]:pr-3 [&_tr]:border-t [&_tr]:border-line">
                <tr><td className="font-semibold">App navigation</td><td>Left rail, 232 px</td><td>Top bar + bottom tabs</td><td>Left rail</td><td>Top bar + bottom tabs</td></tr>
                <tr><td className="font-semibold">Tool tray</td><td>Left, vertical</td><td>Bottom, horizontal</td><td>Left or right, 60 px buttons</td><td>Bottom, scrolls</td></tr>
                <tr><td className="font-semibold">Board actions</td><td>Top right</td><td>Top right, icons only</td><td>Bottom right (reach zone)</td><td>Top right + More menu</td></tr>
                <tr><td className="font-semibold">Right panel slot</td><td>Docked, 380 px</td><td>Bottom sheet</td><td>Docked, 440 px, lower 72%</td><td>Bottom sheet</td></tr>
                <tr><td className="font-semibold">Library layout</td><td>3 columns ≥ 1180 px</td><td>2 columns</td><td>3 columns</td><td>1 column</td></tr>
                <tr><td className="font-semibold">PDF reader</td><td>Thumbnails · page · insert</td><td>Strip on top · page · insert below</td><td>Thumbnails · page · insert</td><td>Stacked</td></tr>
              </tbody>
            </table>
          </div>
        </Section>

        {/* ---------------- Input ---------------- */}
        <Section id="input" title="Touch and stylus" lead="Rules for pen, finger and mouse. They are demonstrated in the canvas and become engine requirements for A2-T3.">
          <div className="grid md:grid-cols-2 gap-4">
            {[
              [<PenLine key="p" />, 'Pen draws, fingers navigate', 'With “Draw with stylus only” on, a touch on the board pans and two fingers pinch-zoom, while the pen keeps drawing. This rejects palm touches on panels.'],
              [<Hand key="h" />, 'Navigation is always available', 'Two-finger pinch and pan, Ctrl or ⌘ + wheel to zoom, the middle mouse button to pan, and the Pan tool (H). Navigating never ends a tool.'],
              [<MonitorPlay key="m" />, 'Teach mode', 'Hides everything except pen, highlighter, eraser and pan, and shows large page arrows at the bottom corners. Esc exits.'],
              [<Sparkles key="s" />, 'No hover-only information', 'Tooltips also show on keyboard focus. Every hover affordance has a tap or press equivalent. Pressure from the pen controls stroke width.'],
            ].map(([icon, t, b]) => (
              <div key={t as string} className="card p-4 flex gap-3"><span className="w-9 h-9 rounded-md bg-primary-soft text-primary grid place-items-center flex-none [&>svg]:w-5 [&>svg]:h-5">{icon}</span><div className="grid gap-1"><h3 className="text-md font-ui font-semibold">{t}</h3><p className="text-sm text-ink-2">{b}</p></div></div>
            ))}
          </div>
          <div className="card p-4 overflow-x-auto">
            <h3 className="text-md font-ui font-semibold mb-2">Keyboard shortcuts (board)</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-6 gap-y-1.5 text-sm">
              {[['V', 'Select'], ['H', 'Pan'], ['P', 'Pen'], ['M', 'Highlighter'], ['E', 'Eraser'], ['R', 'Shapes'], ['L', 'Arrow'], ['T', 'Text'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['[ ]', 'Previous / next page'], ['Delete', 'Delete selection'], ['Esc', 'Close panel / exit Teach']].map(([k, l]) => (
                <div key={k} className="flex items-center gap-2"><span className="kbd">{k}</span><span className="text-ink-2">{l}</span></div>
              ))}
            </div>
          </div>
        </Section>

        {/* ---------------- Architecture ---------------- */}
        <Section id="architecture" title="Architecture mapping" lead="The prototype source mirrors the approved packages, so each screen element already has an owner. No shared contract was changed.">
          <div className="card p-4 overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead><tr className="text-left text-xs text-ink-3"><th className="py-1.5 font-semibold">Design element</th><th className="font-semibold">Package · owner</th><th className="font-semibold">Integration point</th><th className="font-semibold">Backlog</th></tr></thead>
              <tbody className="[&_td]:py-2 [&_td]:pr-3 [&_tr]:border-t [&_tr]:border-line">
                {[
                  ['Tokens, themes, density, primitives, Panel, Toolbar, EmptyState, Toast', '@cat/ui · Agent 1', 'Tailwind preset + public index', 'A1-T2'],
                  ['App rail and tabs, Home, New board dialog, board page frame, trays layout, Teach mode', 'apps/web · Agent 1', 'Routes; slots board.toolbar, board.sidebar.right, board.panel.bottom', 'A1-T5, A1-T4'],
                  ['Canvas, core tools, selection, pan and zoom, page navigator data, undo', '@cat/canvas-engine · Agent 2', '<CanvasView>, EngineCommands, plugin API', 'A2-T2, A2-T3'],
                  ['Ink options (colours, sizes)', 'apps/web over the engine API', 'Engine tool options API', 'A2-T3'],
                  ['Tool catalogue, ruler, protractor, compass, set square, timer, calculators, graph, equation, 3D', '@cat/teaching-tools · Agent 4', 'Overlays, tools, custom elements, slot contribution', 'A4-T1, A4-T2, A4-T6'],
                  ['Library, course outline, lesson plan, catalogue empty state, PDF reader, lesson panel', '@cat/curriculum · Agent 5', 'Route contributions; curriculum/pdf-page element', 'A5-T0, A5-T1, A5-T3'],
                  ['Copilot panel, context chips, proposals, ghost preview', '@cat/ai-assistant · Agent 6', 'board.sidebar.right; CanvasProposal through an engine overlay', 'A6-T2, A6-T3'],
                ].map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i === 0 ? 'font-semibold' : i === 3 ? 'font-mono text-xs' : ''}>{c}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          <div className="card p-4 text-sm text-ink-2 grid gap-2">
            <h3 className="text-md font-ui font-semibold text-ink">Notes for implementers</h3>
            <ul className="list-disc pl-5 grid gap-1">
              <li>The prototype canvas is SVG so the design could be explored quickly. The production renderer stays PixiJS (or Konva) per ADR-004. None of the prototype engine code is meant to be reused.</li>
              <li>Custom elements render through a registry. That is the same shape as the CanvasPlugin API: curriculum and teaching tools register renderers, and the engine never imports them.</li>
              <li>Only one right-panel contribution is open at a time. This keeps the canvas visible on laptops and gives each feature a single, predictable place.</li>
              <li>Copilot output is rendered as plain text. Canvas changes are only applied when the teacher presses “Add to board”, and they land as one undo step.</li>
            </ul>
          </div>
        </Section>

        {/* ---------------- Decisions ---------------- */}
        <Section id="decisions" title="Decisions needed from the product owner">
          <ol className="grid gap-3">
            {[
              ['Typography', 'Still open. This prototype uses Atkinson Hyperlegible Next and Bricolage Grotesque as a proposal. The first @cat/ui build used Inter and Plus Jakarta Sans, from your earlier decision. Please confirm one pair, and the token files will be updated to match.'],
              ['Ink shades on dark surfaces', 'Confirm the light-page and dark-page shades for each colour slot (see the visibility table). They become the stored values for new ink.'],
              ['Cursive style', 'Playwrite GB J (joined, UK school style) is shown. Playwrite has variants for other countries’ school scripts. Pick the one that matches your curriculum.'],
              ['Cursive in saved boards', 'The canvas schema allows sans, serif, mono and handwriting fonts. Cursive needs one more value, requested as CR-004 (Lead Architect). Until then, Print maps to handwriting.'],
              ['Flat panel reach mode', 'Confirm that moving board actions to the bottom on panels is preferred over a duplicated top bar. It needs a test on a real panel.'],
              ['New board content in the schema', 'More 2D shapes, 3D solid drawings, sticky notes and measured lines are not in the v1 canvas schema. Requested as CR-005 (Lead Architect, with Agents 2 and 4). They stay prototype-only until approved.'],
              ['Owners for media tools', 'Screen recording, document camera, YouTube, search, translate and meeting links have no owning package yet. A split between Agent 4 and Agent 1 is proposed in CR-006.'],
            ].map(([t, b], i) => (
              <li key={t} className="card p-4 flex gap-3"><span className="w-7 h-7 rounded-full bg-chalk-soft grid place-items-center text-sm font-bold tabular flex-none">{i + 1}</span><div className="grid gap-0.5"><h3 className="text-md font-ui font-semibold">{t}</h3><p className="text-sm text-ink-2">{b}</p></div></li>
            ))}
          </ol>
        </Section>
      </div>
    </div>
  );
}

/* ---------- pieces ---------- */
function DirectionCard({ name, tag, verdict, preview, pros, cons, recommended }: { name: string; tag: string; verdict: string; preview: ReactNode; pros: string[]; cons: string[]; recommended?: boolean }) {
  return (
    <article className={cx('card overflow-hidden grid content-start', recommended && '!border-primary border-2')}>
      <div className="aspect-[16/10] border-b border-line overflow-hidden">{preview}</div>
      <div className="p-4 grid gap-3">
        <div className="grid gap-0.5"><div className="flex items-center gap-2"><h3 className="text-xl">{name}</h3>{recommended && <span className="badge badge-primary"><Check />Recommended</span>}</div><span className="text-xs text-ink-3">{tag}</span></div>
        <ul className="grid gap-1 text-sm">{pros.map((p) => <li key={p} className="flex gap-2"><Plus className="w-4 h-4 text-success flex-none mt-0.5" />{p}</li>)}</ul>
        <ul className="grid gap-1 text-sm text-ink-2">{cons.map((p) => <li key={p} className="flex gap-2"><span className="w-4 text-center text-danger font-bold flex-none">−</span>{p}</li>)}</ul>
        <p className="text-xs font-semibold text-ink-2 border-t border-line pt-2">{verdict}</p>
      </div>
    </article>
  );
}
const LedgerPreview = () => (
  <svg viewBox="0 0 320 200" className="w-full h-full" aria-label="Ledger direction sketch">
    <rect width="320" height="200" fill="#f5f6f8" /><rect width="320" height="22" fill="#ffffff" stroke="#d9dde3" />
    {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={10 + i * 34} y={7} width={26} height={8} rx={2} fill="#c3c9d2" />)}
    <rect y="22" width="54" height="178" fill="#eceff3" />{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x={8} y={32 + i * 16} width={38} height={7} rx={2} fill="#c3c9d2" />)}
    <rect x="64" y="32" width="246" height="158" fill="#fff" stroke="#d9dde3" />
    <path d="M90 120 q30 -50 60 0 t60 0" stroke="#3b6fd9" strokeWidth="2.5" fill="none" />
  </svg>
);
const AssemblyPreview = () => (
  <svg viewBox="0 0 320 200" className="w-full h-full" aria-label="Assembly direction sketch">
    <rect width="320" height="200" fill="#fff4e0" />
    <rect x="10" y="10" width="300" height="140" rx="18" fill="#ffffff" stroke="#ffb347" strokeWidth="3" />
    <path d="M60 100 q30 -50 60 0 t60 0" stroke="#7b3fe4" strokeWidth="5" fill="none" strokeLinecap="round" />
    {['#ff5a5f', '#ffb400', '#00a699', '#7b3fe4', '#3b82f6'].map((c, i) => <circle key={c} cx={50 + i * 55} cy={176} r={17} fill={c} />)}
  </svg>
);
const SlatePreview = () => (
  <svg viewBox="0 0 320 200" className="w-full h-full" aria-label="Slate direction sketch">
    <rect width="320" height="200" fill="#ffffff" />
    <defs><pattern id="sl-g" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" fill="none" stroke="#e4e9e6" /></pattern></defs>
    <rect width="320" height="200" fill="url(#sl-g)" />
    <rect x="10" y="58" width="24" height="88" rx="7" fill="#fff" stroke="#d3dad6" />
    {[0, 1, 2, 3].map((i) => <rect key={i} x={15} y={64 + i * 20} width={14} height={14} rx={4} fill={i === 1 ? '#dcebe6' : '#eaeeeb'} />)}
    <rect x="10" y="10" width="96" height="22" rx="7" fill="#fff" stroke="#d3dad6" />
    <rect x="236" y="10" width="74" height="22" rx="7" fill="#fff" stroke="#d3dad6" /><rect x="282" y="15" width="22" height="12" rx="4" fill="#1d5c50" />
    <rect x="120" y="172" width="80" height="20" rx="7" fill="#fff" stroke="#d3dad6" />
    <text x="70" y="88" fontSize="18" fill="#17201e" style={{ fontFamily: 'var(--font-display)' }}>3/4 = 6/8</text>
    <path d="M70 120 q30 -40 60 0 t60 0" stroke="#d2463c" strokeWidth="3" fill="none" strokeLinecap="round" />
    <path d="M200 70 l60 0" stroke="#e2b23a" strokeWidth="10" opacity=".45" strokeLinecap="round" />
  </svg>
);

function TokenColors() {
  const groups: [string, string[]][] = [
    ['Surfaces', ['c-bg', 'c-surface', 'c-surface-2', 'c-surface-3', 'c-canvas']],
    ['Text and lines', ['c-ink', 'c-ink-2', 'c-ink-3', 'c-line', 'c-line-strong']],
    ['Brand', ['c-primary', 'c-primary-soft', 'c-chalk', 'c-chalk-soft', 'c-focus']],
    ['Semantic', ['c-success', 'c-warning', 'c-danger', 'c-info']],
  ];
  const [theme, setTheme] = useState<keyof typeof THEMES>('Light');
  const t = THEMES[theme];
  return (
    <div className="card p-4 grid gap-4">
      <div className="flex items-center gap-3 flex-wrap"><h3 className="text-md font-ui font-semibold flex-1">Colour</h3>
        <Segmented label="Theme values" value={theme} onChange={setTheme} options={Object.keys(THEMES).map((k) => ({ value: k as keyof typeof THEMES, label: k }))} /></div>
      <div className="grid md:grid-cols-2 gap-5">
        {groups.map(([g, keys]) => (
          <div key={g} className="grid gap-2">
            <span className="eyebrow">{g}</span>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
              {keys.map((k) => (
                <div key={k} className="grid gap-1">
                  <span className="h-12 rounded-md border border-line" style={{ background: t[k] }} />
                  <span className="text-xs font-semibold font-mono truncate">--{k}</span>
                  <span className="text-[11px] text-ink-3 font-mono uppercase">{t[k]}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-2">
        <span className="eyebrow">Legacy ink tokens (superseded by the surface-aware palette in Appearance and canvas)</span>
        <div className="flex flex-wrap gap-3">
          {['ink-default', 'ink-red', 'ink-blue', 'ink-green', 'ink-yellow', 'ink-purple', 'ink-orange'].map((k) => (
            <div key={k} className="flex items-center gap-2"><span className="w-7 h-7 rounded-full border border-line-strong" style={{ background: t[k] }} /><span className="text-xs font-mono">{k.replace('ink-', '')}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TypeScale() {
  const rows: [string, string, string, string][] = [
    ['text-4xl', '48 / 1.05', 'display', 'Good afternoon'], ['text-3xl', '36 / 1.1', 'display', 'Library'], ['text-2xl', '28 / 1.2', 'display', 'Equivalent fractions'],
    ['text-xl', '22 / 1.3', 'display', 'Unit 2 · Fractions'], ['text-lg', '18 / 1.45', 'ui', 'Put pages on a board'], ['text-md', '16 / 1.5', 'ui', 'Multiply the top and bottom by the same number.'],
    ['text-sm', '14 / 1.45', 'ui', 'Default size for controls and panel text'], ['text-xs', '12 / 1.4', 'ui', 'Meta, badges and hints'],
  ];
  return (
    <div className="card p-4 grid gap-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1"><h3 className="text-md font-ui font-semibold">Type</h3>
        <span className="badge badge-warning">Proposal, not final</span><span className="text-xs text-ink-3">Display: Bricolage Grotesque 500–700 · UI: Atkinson Hyperlegible Next 400–700 · Numbers: Atkinson Hyperlegible Mono, tabular. These stay a documented proposal until typography is confirmed.</span></div>
      <div className="grid gap-2">
        {rows.map(([cls, spec, face, sample]) => (
          <div key={cls} className="grid grid-cols-[88px_76px_minmax(0,1fr)] items-baseline gap-3 border-t border-line pt-2">
            <span className="font-mono text-xs text-ink-2">{cls}</span><span className="font-mono text-xs text-ink-3">{spec}</span>
            <span className={cx(cls, face === 'display' ? 'font-display font-semibold' : 'font-ui', 'truncate')}>{sample}</span>
          </div>
        ))}
        <div className="grid grid-cols-[88px_76px_minmax(0,1fr)] items-baseline gap-3 border-t border-line pt-2">
          <span className="font-mono text-xs text-ink-2">mono</span><span className="font-mono text-xs text-ink-3">timer, ruler</span><span className="font-mono text-2xl tabular">04:59 · 47° · 12.5 cm</span>
        </div>
      </div>
    </div>
  );
}

function SpacingRadius() {
  const space = [['1', 4], ['2', 8], ['3', 12], ['4', 16], ['6', 24], ['8', 32], ['12', 48], ['16', 64]] as const;
  const radius = [['xs', 4, 'swatches'], ['sm', 6, 'inputs'], ['md', 10, 'buttons'], ['lg', 14, 'trays, cards'], ['xl', 20, 'dialogs, sheets'], ['pill', 999, 'badges']] as const;
  return (
    <div className="card p-4 grid gap-4">
      <h3 className="text-md font-ui font-semibold">Spacing (4 px base) and radius</h3>
      <div className="grid gap-1.5">
        {space.map(([k, v]) => <div key={k} className="flex items-center gap-3 text-xs"><span className="font-mono w-16 text-ink-2">space-{k}</span><span className="h-3 rounded-xs bg-primary" style={{ width: v * 2 }} /><span className="text-ink-3 tabular">{v}px</span></div>)}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {radius.map(([k, v, use]) => (
          <div key={k} className="grid gap-1 justify-items-start"><span className="w-14 h-10 bg-surface-2 border border-line-strong" style={{ borderRadius: Math.min(v, 20) }} /><span className="font-mono text-xs">radius-{k}</span><span className="text-[11px] text-ink-3">{v === 999 ? 'full' : `${v}px`} · {use}</span></div>
        ))}
      </div>
    </div>
  );
}

function ShadowsMotion() {
  return (
    <div className="card p-4 grid gap-4">
      <h3 className="text-md font-ui font-semibold">Elevation and motion</h3>
      <div className="grid grid-cols-3 gap-4 py-2">
        {[['shadow-sm', 'Cards at rest'], ['shadow-md', 'Floating trays'], ['shadow-lg', 'Dialogs, popovers']].map(([s, use]) => (
          <div key={s} className="grid gap-2 justify-items-center text-center"><span className="w-full h-14 rounded-lg bg-surface" style={{ boxShadow: `var(--${s})` }} /><span className="font-mono text-xs">{s}</span><span className="text-[11px] text-ink-3">{use}</span></div>
        ))}
      </div>
      <ul className="text-sm text-ink-2 grid gap-1">
        <li><span className="font-mono text-xs text-ink">dur-fast 120ms</span>: hovers, presses, tool switches</li>
        <li><span className="font-mono text-xs text-ink">dur-base 200ms</span>: panels, sheets, popovers (ease-out)</li>
        <li>Ink is never animated. Reduced-motion users get 0 ms everywhere.</li>
        <li>Layers: canvas 0 · overlays 10 · trays 20 · panels 30 · popovers 40 · dialogs 50 · toasts 60</li>
      </ul>
    </div>
  );
}

function DensityTable() {
  return (
    <div className="card p-4 overflow-x-auto">
      <h3 className="text-md font-ui font-semibold mb-2">Density</h3>
      <table className="w-full text-sm tabular min-w-[520px]">
        <thead><tr className="text-left text-xs text-ink-3"><th className="py-1.5 font-semibold">Mode</th><th className="font-semibold">When</th><th className="font-semibold">Target</th><th className="font-semibold">Tool button</th><th className="font-semibold">Icon</th><th className="font-semibold">Type scale</th></tr></thead>
        <tbody className="[&_td]:py-2 [&_tr]:border-t [&_tr]:border-line">
          <tr><td className="font-semibold">Laptop (compact)</td><td>Fine pointer</td><td>36 px</td><td>40 px</td><td>20 px</td><td>×1.00</td></tr>
          <tr><td className="font-semibold">Tablet (comfortable)</td><td>Coarse pointer</td><td>44 px</td><td>48 px</td><td>22 px</td><td>×1.06</td></tr>
          <tr><td className="font-semibold">Panel</td><td>Coarse pointer, ≥ 1600 px</td><td>56 px</td><td>60 px</td><td>26 px</td><td>×1.25</td></tr>
        </tbody>
      </table>
      <p className="text-xs text-ink-3 mt-2">All modes meet WCAG 2.5.8 target size (24 px minimum). Tablet and Panel also meet the 44 px enhanced target.</p>
    </div>
  );
}

function ComponentGallery() {
  const toast = useToast();
  const [dlg, setDlg] = useState(false);
  const [sw, setSw] = useState(true);
  const [seg, setSeg] = useState('a');
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Specimen title="Buttons">
        <div className="flex flex-wrap gap-2"><Button variant="primary" icon={<Plus />}>New board</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger" icon={<Trash2 />}>Delete</Button><Button variant="primary" disabled>Disabled</Button></div>
        <div className="flex flex-wrap gap-2 items-center"><Button size="sm">Small</Button><Button size="lg" variant="primary">Large</Button>
          <IconButton label="Settings"><Settings /></IconButton><IconButton label="Pen" active><PenLine /></IconButton><IconButton label="Notifications" disabled><Bell /></IconButton></div>
      </Specimen>
      <Specimen title="Inputs">
        <div className="field"><label className="field-label" htmlFor="g-in">Board title</label><input id="g-in" className="input" placeholder="Photosynthesis recap" /><span className="field-hint">Up to 200 characters.</span></div>
        <div className="field"><label className="field-label" htmlFor="g-err">Pages</label><input id="g-err" className="input font-mono" defaultValue="7-2" aria-invalid="true" /><span className="field-error">Pages must be between 1 and 4.</span></div>
        <div className="flex items-center gap-3"><Switch id="g-sw" label="Draw with stylus only" checked={sw} onChange={setSw} /><label htmlFor="g-sw" className="text-sm">Draw with stylus only</label></div>
        <Segmented label="Example" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Current page' }, { value: 'b', label: 'New pages' }]} />
      </Specimen>
      <Specimen title="Toolbar (roving focus: try the arrow keys)">
        <Toolbar label="Example tools" className="tray inline-flex gap-1 p-1.5">
          {[<PenLine key={1} />, <Hand key={2} />, <Search key={3} />, <Wrench key={4} />].map((ic, i) => <IconButton key={i} label={['Pen', 'Pan', 'Find', 'Tools'][i]!} active={i === 0}>{ic}</IconButton>)}
        </Toolbar>
        <div className="flex flex-wrap gap-1.5"><span className="badge">Neutral</span><span className="badge badge-primary">Primary</span><span className="badge badge-chalk">Up next</span><span className="badge badge-info">Planned</span><span className="badge badge-success"><Check />Added</span><span className="badge badge-warning">Not saved</span><span className="badge badge-danger">Failed</span><ProtoTag /></div>
      </Specimen>
      <Specimen title="Menus, dialogs, toasts">
        <div className="flex flex-wrap gap-2">
          <Menu.Root><Menu.Trigger asChild><Button icon={<ChevronDown />}>Board actions</Button></Menu.Trigger>
            <Menu.Content align="start"><Menu.Label>Board</Menu.Label><Menu.Item><ArrowRight />Open</Menu.Item><Menu.Item><BookOpen />Link to lesson</Menu.Item><Menu.Separator /><Menu.Item className="!text-danger"><Trash2 />Delete…</Menu.Item></Menu.Content></Menu.Root>
          <Button onClick={() => setDlg(true)}>Open dialog</Button>
          <Button onClick={() => toast('Board deleted')}>Show toast</Button>
          <Button onClick={() => toast('Upload failed: file is larger than 50 MB', 'danger')}>Error toast</Button>
        </div>
        <Dialog open={dlg} onOpenChange={setDlg} title="Delete “Angles on a line”?" description="The board and all its pages are removed."
          footer={<><Button onClick={() => setDlg(false)}>Keep board</Button><Button variant="danger" onClick={() => setDlg(false)}>Delete board</Button></>} />
        <Tabs.Root defaultValue="one"><Tabs.List className="tab-list" aria-label="Example tabs"><Tabs.Trigger className="tab" value="one"><LayoutGrid className="w-4 h-4" />My courses</Tabs.Trigger><Tabs.Trigger className="tab" value="two"><Library className="w-4 h-4" />Catalogue</Tabs.Trigger></Tabs.List>
          <Tabs.Content value="one" className="pt-2 text-sm text-ink-2">Tabs follow the WAI-ARIA pattern: arrow keys move, Enter selects.</Tabs.Content><Tabs.Content value="two" className="pt-2 text-sm text-ink-2">Second tab.</Tabs.Content></Tabs.Root>
      </Specimen>
      <Specimen title="Side panel (board.sidebar.right frame)">
        <div className="h-[260px] border border-line rounded-lg overflow-hidden">
          <Panel title="Lesson" icon={<BookOpen />} subtitle="Equivalent fractions" onClose={() => {}}>
            <div className="p-4 grid gap-2 text-sm"><span className="eyebrow">Objectives</span>{['Recognise equivalent fractions', 'Generate by multiplying', 'Simplify to lowest terms'].map((o) => <span key={o} className="flex gap-2"><Check className="w-4 h-4 text-success" />{o}</span>)}</div>
          </Panel>
        </div>
      </Specimen>
      <Specimen title="Cards and loading">
        <div className="grid grid-cols-2 gap-3">
          <div className="card card-interactive overflow-hidden"><div className="aspect-[16/10] bg-canvas border-b border-line" /><div className="p-3 grid gap-1"><span className="text-sm font-semibold">Balanced forces</span><span className="text-xs text-ink-3 flex items-center gap-1"><Clock className="w-3 h-3" />7 days ago</span></div></div>
          <div className="card overflow-hidden" aria-busy="true" aria-label="Loading board"><div className="aspect-[16/10] skeleton !rounded-none" /><div className="p-3 grid gap-2"><span className="skeleton h-3.5 w-3/4" /><span className="skeleton h-3 w-1/2" /></div></div>
        </div>
      </Specimen>
      <Specimen title="Empty states: no content yet vs unavailable" wide>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="border border-line rounded-lg"><EmptyState icon={<Inbox />} title="No boards yet" body="Create a board for your next lesson." action={<Button variant="primary" size="sm" icon={<Plus />}>New board</Button>} /></div>
          <div className="border border-line rounded-lg"><EmptyState tone="unavailable" icon={<AlertTriangle />} title="AI assistant is not configured on this server" body="An administrator needs to connect a provider." /></div>
        </div>
      </Specimen>
    </div>
  );
}
function Specimen({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return <div className={cx('card p-4 grid gap-3 content-start', wide && 'md:col-span-2')}><h3 className="eyebrow">{title}</h3>{children}</div>;
}

function InventoryTable() {
  const rows: [string, string, string][] = [
    ['Button', 'primary · secondary · ghost · danger; sm · md · lg; icon slot', 'Ready in prototype'],
    ['IconButton', 'required label → tooltip and aria-label; active; shortcut hint', 'Ready in prototype'],
    ['Input / TextArea / Select', 'label, hint, error with aria-describedby and aria-invalid', 'Ready in prototype'],
    ['Switch · Segmented · Checkbox', 'role=switch; pressed state; native checkbox with accent', 'Ready in prototype'],
    ['Dialog', 'Radix; title and description required; focus trap; Esc', 'Ready in prototype'],
    ['DropdownMenu · Popover · Tooltip', 'Radix; collision-aware; tooltips on focus as well as hover', 'Ready in prototype'],
    ['Tabs', 'Radix; underline style', 'Ready in prototype'],
    ['Toolbar', 'roving focus with arrow keys, Home and End; vertical or horizontal', 'Ready in prototype'],
    ['Panel', 'header (icon, title, subtitle, actions, close) · body · footer', 'Ready in prototype'],
    ['Tray', 'the floating surface for board chrome (shadow-md, radius-lg)', 'Ready in prototype'],
    ['Card', 'static and interactive', 'Ready in prototype'],
    ['Badge · ProtoTag · Kbd', 'neutral, primary, chalk, info, success, warning, danger', 'Ready in prototype'],
    ['EmptyState', 'neutral (nothing yet) and unavailable (feature off)', 'Ready in prototype'],
    ['Toast + useToast', 'polite live region; neutral, success, danger', 'Ready in prototype'],
    ['Skeleton · Spinner', 'shimmer, honouring reduced motion', 'Skeleton only'],
    ['Bottom sheet', 'Panel frame on tablet and phone, with grab handle and scrim', 'Ready in prototype'],
  ];
  return (
    <div className="card p-4 overflow-x-auto">
      <table className="w-full text-sm min-w-[600px]">
        <thead><tr className="text-left text-xs text-ink-3"><th className="py-1.5 font-semibold">Component (@cat/ui)</th><th className="font-semibold">Variants and behaviour</th><th className="font-semibold">Status</th></tr></thead>
        <tbody className="[&_td]:py-2 [&_td]:pr-3 [&_tr]:border-t [&_tr]:border-line">{rows.map((r) => <tr key={r[0]}><td className="font-semibold">{r[0]}</td><td className="text-ink-2">{r[1]}</td><td><span className={cx('badge', r[2] === 'Ready in prototype' ? 'badge-success' : 'badge-warning')}>{r[2]}</span></td></tr>)}</tbody>
      </table>
    </div>
  );
}

function ScreenCard({ n, title, body, onOpen, hint }: { n: string; title: string; body: string; onOpen: () => void; hint?: string }) {
  return (
    <button type="button" onClick={onOpen} className="card card-interactive p-4 grid gap-2 text-left content-start">
      <span className="flex items-center gap-2"><span className="w-7 h-7 rounded-full bg-primary text-primary-on grid place-items-center text-sm font-bold tabular">{n}</span><span className="font-semibold">{title}</span></span>
      <span className="text-sm text-ink-2">{body}</span>
      <span className="text-sm font-semibold text-primary inline-flex items-center gap-1">Open{hint && <span className="font-normal text-ink-3">· {hint}</span>}<ArrowRight className="w-4 h-4" /></span>
    </button>
  );
}

function DeviceCard({ title, range, points, diagram }: { title: string; range: string; points: string[]; diagram: 'laptop' | 'tablet' | 'panel' | 'phone' }) {
  return (
    <div className="card p-4 grid gap-3 content-start">
      <DeviceDiagram kind={diagram} />
      <div><h3 className="text-md font-ui font-semibold">{title}</h3><span className="text-xs text-ink-3">{range}</span></div>
      <ul className="grid gap-1 text-sm text-ink-2">{points.map((p) => <li key={p} className="flex gap-2"><span className="w-1 h-1 rounded-full bg-ink-3 mt-2 flex-none" />{p}</li>)}</ul>
    </div>
  );
}
function DeviceDiagram({ kind }: { kind: 'laptop' | 'tablet' | 'panel' | 'phone' }) {
  const dims = { laptop: [160, 100], tablet: [120, 90], panel: [180, 100], phone: [56, 100] }[kind];
  const [w, h] = dims as [number, number];
  const tray = 'var(--c-primary)', soft = 'var(--c-line-strong)';
  return (
    <svg viewBox="0 0 190 110" className="w-full h-[110px]" role="img" aria-label={`${kind} workspace layout`}>
      <rect x={(190 - w) / 2} y={(110 - h) / 2} width={w} height={h} rx={kind === 'phone' ? 10 : 6} fill="var(--c-canvas)" stroke="var(--c-ink-3)" strokeWidth={1.5} />
      {(() => {
        const x0 = (190 - w) / 2, y0 = (110 - h) / 2;
        if (kind === 'laptop') return <g><rect x={x0 + 5} y={y0 + 30} width={8} height={40} rx={2} fill={tray} /><rect x={x0 + 5} y={y0 + 5} width={40} height={8} rx={2} fill={soft} /><rect x={x0 + w - 45} y={y0 + 5} width={40} height={8} rx={2} fill={soft} /><rect x={x0 + w / 2 - 18} y={y0 + h - 13} width={36} height={8} rx={2} fill={soft} /><rect x={x0 + w - 40} y={y0 + 18} width={35} height={h - 23} rx={3} fill="var(--c-chalk)" opacity={0.5} /></g>;
        if (kind === 'tablet') return <g><rect x={x0 + w / 2 - 35} y={y0 + h - 22} width={70} height={9} rx={2} fill={tray} /><rect x={x0 + 5} y={y0 + 5} width={30} height={8} rx={2} fill={soft} /><rect x={x0 + w - 35} y={y0 + 5} width={30} height={8} rx={2} fill={soft} /><rect x={x0} y={y0 + h * 0.45} width={w} height={h * 0.55} rx={5} fill="var(--c-chalk)" opacity={0.35} /></g>;
        if (kind === 'panel') return <g><rect x={x0 + 5} y={y0 + 40} width={10} height={50} rx={2} fill={tray} /><rect x={x0 + 5} y={y0 + 5} width={40} height={8} rx={2} fill={soft} /><rect x={x0 + w - 60} y={y0 + h - 14} width={55} height={9} rx={2} fill={tray} /><rect x={x0 + w / 2 - 20} y={y0 + h - 14} width={40} height={9} rx={2} fill={soft} /><rect x={x0 + w - 50} y={y0 + h * 0.28} width={45} height={h * 0.72 - 18} rx={3} fill="var(--c-chalk)" opacity={0.5} /><line x1={x0} x2={x0 + w} y1={y0 + h * 0.35} y2={y0 + h * 0.35} stroke="var(--c-ink-3)" strokeDasharray="3 3" /><text x={x0 + w - 4} y={y0 + h * 0.35 - 3} fontSize={7} textAnchor="end" fill="var(--c-ink-3)">reach zone ↓</text></g>;
        return <g><rect x={x0 + 5} y={y0 + h - 14} width={w - 10} height={8} rx={2} fill={tray} /><rect x={x0 + 5} y={y0 + 6} width={w - 10} height={7} rx={2} fill={soft} /></g>;
      })()}
    </svg>
  );
}
