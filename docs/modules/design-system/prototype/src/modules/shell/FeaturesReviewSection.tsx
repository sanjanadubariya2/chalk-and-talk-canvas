/**
 * Design review: how the full toolbox is organised, what the HueCanvas research changed, and the
 * feature inventory summary. Counts come from features.ts, the same catalogue the dock and Toolbox use.
 */
import { ArrowRight } from 'lucide-react';
import { CATEGORIES, FEATURES, STATUS_LABEL, type FeatureStatus } from '../../features';
import { Button } from '../ui';
import { useNav } from './store';

const SURFACES: { name: string; where: string; holds: string }[] = [
  { name: 'Dock', where: 'Left edge (or right, or bottom on phones). One column of large buttons.', holds: 'Select and Pan, then Draw, Text, Shapes, Insert, Tools, Classroom, Media & web and Live lesson. Each opens a tray. The last button opens the Toolbox tab.' },
  { name: 'Insert tray', where: 'Beside the dock.', holds: 'Five sections: Formats (table with rows × columns, mind map, tree, process flow, cycle, timeline, kanban, Venn, T-chart, document, slide, quiz, poll, chart), Templates, Stickers and stamps, Files and web (picture, PDF, video or sound, CSV, web link, YouTube) and Games.' },
  { name: 'Tools tray', where: 'Beside the dock.', holds: 'Maths, Geometry, Science and Geography as tabs, with one search across all four, so a large set of subject tools stays one tap from the dock.' },
  { name: 'Other trays', where: 'A panel beside the dock, one at a time.', holds: 'Draw and Text show their options (colour, size, font, symbols, dictation). Other trays list their tools as cards; tools that are not available yet are folded away under "Not available yet" with the reason.' },
  { name: 'Top bars', where: 'Top left: board title. Top right: actions.', holds: 'Undo and redo, Find, Split screen, Voice and commands (Ctrl K), Sidebar, Share, Teach, and More (appearance, language, density, stylus-only, dock side).' },
  { name: 'Command bar', where: 'Below the top bar, on demand.', holds: 'Type or say a command ("start screen recording", "set a timer for 5 minutes", "open fractions", "next page"). Hands-free mode listens for "Board, …". Commands run the same actions as the buttons.' },
  { name: 'Bottom bars', where: 'Bottom centre.', holds: 'Zoom and fit, then page navigation and the page manager (add, duplicate, delete, move, rename). Live captions and dictation status appear above them.' },
  { name: 'Sidebar', where: 'Right. Docked from 1280 px, an overlay below that, a sheet on phones. It can be collapsed fully.', holds: 'Properties (selection and page background), Toolbox (search every tool, best matches first), Library (notebooks while teaching) and Copilot.' },
  { name: 'Tool windows', where: 'Floating over the board; can be dragged and minimised.', holds: 'Calculators, solver, timer, simulations, maps, builders and so on. Each can put its result on the page as ordinary, editable content.' },
  { name: 'Toolbox page', where: 'App navigation, outside a board.', holds: 'Every feature by category with status, a search, and an inventory table.' },
];

const GAPS: { theirs: string; ours: string; status: FeatureStatus }[] = [
  { theirs: 'Bottom dock grouping tools into Draw, Shapes, Insert, Tools, Room and More', ours: 'Kept Insert and Tools as trays; Tools holds Maths, Geometry, Science and Geography as tabs with one search. Dock on the side, where it is reachable on a panel.', status: 'new' },
  { theirs: 'Insert: templates, stickers, games, files, web pages, and formats (table, doc, slides, timeline, kanban, diagram, mind map, process flow, quiz, poll)', ours: 'All of these, built as ordinary editable board content from a text outline with live preview; plus cycle, tree, Venn and T-chart. PDFs become pages; CSV becomes a table; Office files are deferred (conversion service), with a PDF or CSV workaround.', status: 'new' },
  { theirs: 'Large searchable shape library (about 2,800 shapes) with uploads', ours: '44 teaching shapes, including 3D solids drawn with hidden edges dashed, with search. Uploads are deferred (needs the asset API and SVG sanitising).', status: 'new' },
  { theirs: 'Ruler, protractor, set square, compass, geometry', ours: 'All four instruments, interactive, plus a triangle solver that draws to scale, area and volume with formulas, coordinate geometry and nets of solids.', status: 'new' },
  { theirs: 'Calculator, graph, equation, solve step by step', ours: 'Basic and scientific calculators (own parser, no eval), function graphs, a step-by-step solver for linear and quadratic equations, fractions, unit converter, statistics and charts, hundred square and teaching clock. Other equation types need a CAS.', status: 'new' },
  { theirs: 'Periodic table, molecules, 3D models, simulations', ours: 'Periodic table, 3D molecules, solids, planets, globe, solar system, molar mass, lab and circuit symbols, and in-house pendulum and projectile simulations. Third-party simulation libraries are deferred (licensing).', status: 'new' },
  { theirs: 'Name picker, team points, timer, quizzes, polls, attendance', ours: 'Timer, stopwatch, dice, name picker, team points, spin wheel, word guess, quiz cards with reveal and a show-of-hands poll. Answers from student devices need a realtime backend. Attendance is excluded: not school management.', status: 'new' },
  { theirs: 'Live share, calls, phone remote', ours: 'Meeting links open the provider. Share states that no link is created: the prototype has no backend. v1 view links and Copy board are planned (ADR-019). Phone remote needs device pairing through the backend.', status: 'integration' },
  { theirs: 'Record lesson, document camera, find on board, present', ours: 'Screen recording (also by voice), document camera, find, Teach mode, live captions and dictation through the browser speech service, with honest permission and failure states.', status: 'new' },
  { theirs: 'Offline status, languages, low-power mode, palm eraser', ours: 'Offline badge and per-tool notices; English, Hindi, Tamil and Spanish for the chrome; low-power mode; stylus-only drawing.', status: 'new' },
  { theirs: 'Save and open a board file; PNG, SVG and PDF export; version history', ours: 'Board file save and open, PNG and SVG export. PDF export and version history wait for the backend (A3-T6).', status: 'new' },
  { theirs: 'AI that creates diagrams, mind maps, quizzes and pictures', ours: 'Copilot in the sidebar proposes content in a preview and places nothing until the teacher accepts. Voice and typed commands call board tools from a fixed, on-device list of phrases (Agent 6 owns the real assistant).', status: 'existing' },
];

const BADGE: Record<FeatureStatus, string> = { existing: 'badge', new: 'badge badge-primary', integration: 'badge badge-warning', deferred: 'badge' };

export function FeaturesReviewSection() {
  const go = useNav();
  const count = (s: FeatureStatus) => FEATURES.filter((f) => f.status === s).length;
  return (
    <div className="grid gap-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(['existing', 'new', 'integration', 'deferred'] as const).map((s) => (
          <div key={s} className="card p-4 grid gap-1"><span className="text-3xl font-semibold tabular">{count(s)}</span><span className="text-sm font-semibold">{STATUS_LABEL[s]}</span></div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<ArrowRight />} onClick={() => go({ name: 'toolbox' })}>Open the Toolbox</Button>
        <span className="text-sm text-ink-3 self-center">{FEATURES.length} features. The same list is in docs/modules/design-system/feature-inventory.md.</span>
      </div>

      <h3 className="text-lg">Information architecture</h3>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-ink-3 border-b border-line"><th className="p-3 font-semibold">Surface</th><th className="p-3 font-semibold">Where</th><th className="p-3 font-semibold">What it holds</th></tr></thead>
          <tbody>{SURFACES.map((s) => <tr key={s.name} className="border-b border-line last:border-0 align-top"><td className="p-3 font-semibold whitespace-nowrap">{s.name}</td><td className="p-3 text-ink-2">{s.where}</td><td className="p-3 text-ink-2">{s.holds}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {CATEGORIES.filter((c) => FEATURES.some((f) => f.category === c.id)).map((c) => {
          const fs = FEATURES.filter((f) => f.category === c.id);
          return (
            <div key={c.id} className="card p-4 grid gap-1.5 content-start">
              <div className="flex items-center gap-2"><span className="font-semibold">{c.label}</span><span className="badge">{c.inDock ? 'Dock tray' : c.group === 'tools' ? 'Tools tab' : 'Elsewhere'}</span><span className="text-xs text-ink-3 ml-auto tabular">{fs.length}</span></div>
              <p className="text-xs text-ink-3">{c.blurb}</p>
              <p className="text-xs text-ink-2">{fs.filter((f) => f.status !== 'deferred').map((f) => f.name).join(' · ')}</p>
            </div>
          );
        })}
      </div>

      <h3 className="text-lg">HueCanvas research: what changed</h3>
      <p className="text-sm text-ink-2" style={{ maxWidth: '76ch' }}>HueCanvas (huecanvas.app) was reviewed on 2026-11-22 as a reference for scope, not as a design to copy. Its capabilities were compared with ours, and each gap was taken in, adapted to our constraints, or deferred with a reason.</p>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-ink-3 border-b border-line"><th className="p-3 font-semibold">HueCanvas offers</th><th className="p-3 font-semibold">Chalk-and-Talk response</th><th className="p-3 font-semibold">Status</th></tr></thead>
          <tbody>{GAPS.map((g) => <tr key={g.theirs} className="border-b border-line last:border-0 align-top"><td className="p-3 text-ink-2">{g.theirs}</td><td className="p-3 text-ink-2">{g.ours}</td><td className="p-3"><span className={BADGE[g.status]}>{STATUS_LABEL[g.status]}</span></td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
