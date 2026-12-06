/**
 * Floating tool windows over the board (prototype of the shell's widget host). A window can be dragged,
 * minimised and closed, never covers the dock for good, and becomes a bottom sheet on phones.
 */
import {
  Atom, Calculator, Camera, ChevronDown, ChevronUp, Clock, Dices, Earth, FlaskConical, GripHorizontal, Hash, Languages,
  Map as MapIcon, Orbit, Search, Sigma, Spline, Timer, Trophy, Users, Video, Circle, X, Box,
  Table2, Divide, Ruler, BarChart3, Grid3x3, AlarmClock, Triangle, Shapes, Waypoints, FlaskRound, CircuitBoard, Activity, Rocket, Globe2,
  HelpCircle, Vote, Disc3, SpellCheck, PlayCircle, Link2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import type { PlanetId } from '../teaching-tools/space-data';
import { CalculatorBody, DiceBody, NumberLineBody, PickerBody, PointsBody, ScientificBody, StopwatchBody, TimerBody } from '../teaching-tools/widgets';
import { cx, IconButton, useMediaQuery } from '../ui';
import { DocCamBody, RecordBody, SearchBody, TranslateBody, YouTubeBody } from './media';
import { PlayerBody, WebLinkBody } from './media-plus';

const ch = () => import('../teaching-tools/chem-ui'), mg = () => import('../teaching-tools/maths-gen');
const MoleculesBody = lazy(() => ch().then((m) => ({ default: m.MoleculeBuilderBody })));
const EquationBody = lazy(() => ch().then((m) => ({ default: m.EquationBody })));
const AtomBody = lazy(() => ch().then((m) => ({ default: m.AtomBody })));
const GraphStudioBody = lazy(() => mg().then((m) => ({ default: m.GraphStudioBody })));
const PracticeBody = lazy(() => mg().then((m) => ({ default: m.PracticeBody })));
const FactorTreeBody = lazy(() => mg().then((m) => ({ default: m.FactorTreeBody })));
const SequenceBody = lazy(() => mg().then((m) => ({ default: m.SequenceBody })));
const ProbabilityTreeBody = lazy(() => mg().then((m) => ({ default: m.ProbabilityTreeBody })));
const WrittenMethodsBody = lazy(() => mg().then((m) => ({ default: m.WrittenMethodsBody })));
const TracingBody = lazy(() => mg().then((m) => ({ default: m.TracingBody })));
const SolidsBody = lazy(() => import('../teaching-tools/science3d').then((m) => ({ default: m.SolidsBody })));
const PlanetBody = lazy(() => import('../teaching-tools/science3d').then((m) => ({ default: m.PlanetBody })));
const SolarBody = lazy(() => import('../teaching-tools/science2d').then((m) => ({ default: m.SolarBody })));
const PeriodicBody = lazy(() => import('../teaching-tools/science2d').then((m) => ({ default: m.PeriodicBody })));
const WorldMapBody = lazy(() => import('../teaching-tools/geo').then((m) => ({ default: m.WorldMapBody })));
const mp = () => import('../teaching-tools/maths-plus'), gt = () => import('../teaching-tools/geometry-tools'), sp = () => import('../teaching-tools/science-plus'), cg = () => import('../teaching-tools/classroom-games');
const BuilderBody = lazy(() => import('../teaching-tools/builder-ui').then((m) => ({ default: m.BuilderBody })));
const SolverBody = lazy(() => mp().then((m) => ({ default: m.SolverBody })));
const FractionsBody = lazy(() => mp().then((m) => ({ default: m.FractionsBody })));
const UnitsBody = lazy(() => mp().then((m) => ({ default: m.UnitsBody })));
const StatsBody = lazy(() => mp().then((m) => ({ default: m.StatsBody })));
const HundredBody = lazy(() => mp().then((m) => ({ default: m.HundredBody })));
const ClockBody = lazy(() => mp().then((m) => ({ default: m.ClockBody })));
const TriangleBody = lazy(() => gt().then((m) => ({ default: m.TriangleBody })));
const MensurationBody = lazy(() => gt().then((m) => ({ default: m.MensurationBody })));
const CoordinatesBody = lazy(() => gt().then((m) => ({ default: m.CoordinatesBody })));
const NetsBody = lazy(() => gt().then((m) => ({ default: m.NetsBody })));
const MolarMassBody = lazy(() => sp().then((m) => ({ default: m.MolarMassBody })));
const LabBody = lazy(() => sp().then((m) => ({ default: m.LabBody })));
const PendulumBody = lazy(() => sp().then((m) => ({ default: m.PendulumBody })));
const ProjectileBody = lazy(() => sp().then((m) => ({ default: m.ProjectileBody })));
const WorldClockBody = lazy(() => import('../teaching-tools/world-clock').then((m) => ({ default: m.WorldClockBody })));
const QuizBody = lazy(() => cg().then((m) => ({ default: m.QuizBody })));
const PollBody = lazy(() => cg().then((m) => ({ default: m.PollBody })));
const WheelBody = lazy(() => cg().then((m) => ({ default: m.WheelBody })));
const WordGuessBody = lazy(() => cg().then((m) => ({ default: m.WordGuessBody })));

export type WidgetId =
  | 'timer' | 'stopwatch' | 'calculator' | 'scientific' | 'numberline' | 'graph' | 'dice' | 'picker' | 'points'
  | 'molecules' | 'periodic' | 'solar' | 'planet' | 'globe' | 'solids' | 'worldmap'
  | 'youtube' | 'search' | 'translate' | 'record' | 'doccam'
  | 'builder' | 'solver' | 'fractions' | 'units' | 'stats' | 'hundred' | 'clock' | 'triangle' | 'mensuration' | 'coordinates' | 'nets'
  | 'molar' | 'lab' | 'pendulum' | 'projectile' | 'worldclock' | 'quiz' | 'poll' | 'wheel' | 'wordguess' | 'player' | 'weblink'
  | 'equation' | 'atom' | 'practice' | 'factors' | 'sequence' | 'probtree' | 'written' | 'tracing';

export interface WidgetCtx {
  api: BoardApi;
  open: (id: WidgetId, param?: string) => void;
  param?: string;
  boardTitle: string;
  searchNotebooks: (q: string) => void;
}
interface WidgetDef { title: string; icon: ReactNode; width: number; Body: ComponentType<WidgetCtx> }

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  timer: { title: 'Timer', icon: <Timer />, width: 300, Body: ({ param }) => <TimerBody initial={param} /> },
  stopwatch: { title: 'Stopwatch', icon: <Clock />, width: 320, Body: () => <StopwatchBody /> },
  calculator: { title: 'Calculator', icon: <Calculator />, width: 300, Body: ({ api }) => <CalculatorBody api={api} /> },
  scientific: { title: 'Scientific calculator', icon: <Sigma />, width: 360, Body: ({ api }) => <ScientificBody api={api} /> },
  numberline: { title: 'Number line', icon: <Hash />, width: 560, Body: ({ api }) => <NumberLineBody api={api} /> },
  graph: { title: 'Graph studio', icon: <Spline />, width: 460, Body: ({ api }) => <GraphStudioBody api={api} /> },
  dice: { title: 'Dice and random numbers', icon: <Dices />, width: 340, Body: ({ api }) => <DiceBody api={api} /> },
  picker: { title: 'Name picker and teams', icon: <Users />, width: 360, Body: () => <PickerBody /> },
  points: { title: 'Team points', icon: <Trophy />, width: 380, Body: () => <PointsBody /> },
  molecules: { title: 'Molecule builder', icon: <Atom />, width: 460, Body: ({ api }) => <MoleculesBody api={api} /> },
  periodic: { title: 'Periodic table', icon: <FlaskConical />, width: 680, Body: ({ api }) => <PeriodicBody api={api} /> },
  solar: { title: 'Solar system', icon: <Orbit />, width: 440, Body: ({ api, open }) => <SolarBody api={api} open3d={(id: PlanetId) => open('planet', id)} /> },
  planet: { title: 'Planets in 3D', icon: <Circle />, width: 400, Body: ({ api, param }) => <PlanetBody api={api} initial={(param as PlanetId) ?? 'earth'} /> },
  globe: { title: 'Globe', icon: <Earth />, width: 400, Body: ({ api }) => <PlanetBody api={api} globe /> },
  solids: { title: '3D solids explorer', icon: <Box />, width: 380, Body: ({ api }) => <SolidsBody api={api} /> },
  worldmap: { title: 'World map', icon: <MapIcon />, width: 720, Body: ({ api }) => <WorldMapBody api={api} /> },
  youtube: { title: 'YouTube video', icon: <Video />, width: 520, Body: ({ api, param }) => <YouTubeBody api={api} initialUrl={param} /> },
  search: { title: 'Search the web', icon: <Search />, width: 380, Body: ({ api, boardTitle, searchNotebooks, param }) => <SearchBody api={api} defaultQuery={param ?? boardTitle} onSearchNotebooks={searchNotebooks} /> },
  translate: { title: 'Translate', icon: <Languages />, width: 380, Body: ({ api }) => <TranslateBody api={api} /> },
  record: { title: 'Screen recording', icon: <Circle />, width: 360, Body: () => <RecordBody /> },
  doccam: { title: 'Document camera', icon: <Camera />, width: 460, Body: ({ api }) => <DocCamBody api={api} /> },
  builder: { title: 'Insert a format', icon: <Table2 />, width: 520, Body: ({ api, param }) => <BuilderBody api={api} initial={param} /> },
  solver: { title: 'Equation solver', icon: <Sigma />, width: 440, Body: ({ api }) => <SolverBody api={api} /> },
  fractions: { title: 'Fractions', icon: <Divide />, width: 460, Body: ({ api }) => <FractionsBody api={api} /> },
  units: { title: 'Unit converter', icon: <Ruler />, width: 400, Body: ({ api }) => <UnitsBody api={api} /> },
  stats: { title: 'Statistics and charts', icon: <BarChart3 />, width: 440, Body: ({ api }) => <StatsBody api={api} /> },
  hundred: { title: 'Hundred square', icon: <Grid3x3 />, width: 420, Body: ({ api }) => <HundredBody api={api} /> },
  clock: { title: 'Teaching clock', icon: <AlarmClock />, width: 360, Body: ({ api }) => <ClockBody api={api} /> },
  triangle: { title: 'Triangle solver', icon: <Triangle />, width: 460, Body: ({ api }) => <TriangleBody api={api} /> },
  mensuration: { title: 'Area, perimeter and volume', icon: <Shapes />, width: 440, Body: ({ api }) => <MensurationBody api={api} /> },
  coordinates: { title: 'Coordinate geometry', icon: <Waypoints />, width: 460, Body: ({ api }) => <CoordinatesBody api={api} /> },
  nets: { title: 'Nets of solids', icon: <Box />, width: 460, Body: ({ api }) => <NetsBody api={api} /> },
  molar: { title: 'Molar mass', icon: <FlaskRound />, width: 420, Body: ({ api }) => <MolarMassBody api={api} /> },
  lab: { title: 'Lab equipment and circuit symbols', icon: <CircuitBoard />, width: 420, Body: ({ api }) => <LabBody api={api} /> },
  pendulum: { title: 'Pendulum simulation', icon: <Activity />, width: 420, Body: ({ api }) => <PendulumBody api={api} /> },
  projectile: { title: 'Projectile simulation', icon: <Rocket />, width: 420, Body: ({ api }) => <ProjectileBody api={api} /> },
  worldclock: { title: 'World clock', icon: <Globe2 />, width: 400, Body: ({ api }) => <WorldClockBody api={api} /> },
  quiz: { title: 'Quiz cards', icon: <HelpCircle />, width: 460, Body: ({ api }) => <QuizBody api={api} /> },
  poll: { title: 'Show-of-hands poll', icon: <Vote />, width: 400, Body: ({ api }) => <PollBody api={api} /> },
  wheel: { title: 'Spin the wheel', icon: <Disc3 />, width: 340, Body: ({ api }) => <WheelBody api={api} /> },
  wordguess: { title: 'Word guess', icon: <SpellCheck />, width: 400, Body: ({ api }) => <WordGuessBody api={api} /> },
  player: { title: 'Video or sound', icon: <PlayCircle />, width: 480, Body: ({ api, param }) => <PlayerBody api={api} param={param} /> },
  weblink: { title: 'Web link', icon: <Link2 />, width: 400, Body: ({ api, open }) => <WebLinkBody api={api} open={open} /> },
  equation: { title: 'Equation balancer', icon: <FlaskRound />, width: 460, Body: ({ api }) => <EquationBody api={api} /> },
  atom: { title: 'Atoms and electrons', icon: <Atom />, width: 420, Body: ({ api }) => <AtomBody api={api} /> },
  practice: { title: 'Practice questions', icon: <HelpCircle />, width: 440, Body: ({ api }) => <PracticeBody api={api} /> },
  factors: { title: 'Prime factors, HCF and LCM', icon: <Grid3x3 />, width: 440, Body: ({ api }) => <FactorTreeBody api={api} /> },
  sequence: { title: 'Sequences', icon: <Hash />, width: 440, Body: ({ api }) => <SequenceBody api={api} /> },
  probtree: { title: 'Probability tree', icon: <Dices />, width: 460, Body: ({ api }) => <ProbabilityTreeBody api={api} /> },
  written: { title: 'Written methods', icon: <Calculator />, width: 440, Body: ({ api }) => <WrittenMethodsBody api={api} /> },
  tracing: { title: 'Tracing sheet', icon: <Spline />, width: 460, Body: ({ api }) => <TracingBody api={api} /> },
};

export interface OpenWidget { key: string; id: WidgetId; param?: string; x: number; y: number; min: boolean; z: number }

export function WidgetLayer({ open, setOpen, ctx }: { open: OpenWidget[]; setOpen: (fn: (w: OpenWidget[]) => OpenWidget[]) => void; ctx: Omit<WidgetCtx, 'param'> }) {
  const phone = !useMediaQuery('(min-width: 640px)');
  const front = (key: string) => setOpen((ws) => { const z = Math.max(0, ...ws.map((w) => w.z)) + 1; return ws.map((w) => (w.key === key ? { ...w, z } : w)); });
  return (
    <>
      {open.map((w) => (
        <WidgetWindow key={w.key} w={w} phone={phone} onFront={() => front(w.key)}
          onMove={(x, y) => setOpen((ws) => ws.map((v) => (v.key === w.key ? { ...v, x, y } : v)))}
          onMin={() => setOpen((ws) => ws.map((v) => (v.key === w.key ? { ...v, min: !v.min } : v)))}
          onClose={() => setOpen((ws) => ws.filter((v) => v.key !== w.key))}>
          <Suspense fallback={<div className="p-6 text-sm text-ink-3">Loading…</div>}>
            {(() => { const B = WIDGETS[w.id].Body; return <B key={w.id === 'builder' || w.id === 'player' ? w.param : undefined} {...ctx} param={w.param} />; })()}
          </Suspense>
        </WidgetWindow>
      ))}
    </>
  );
}

function WidgetWindow({ w, phone, onFront, onMove, onMin, onClose, children }: {
  w: OpenWidget; phone: boolean; onFront: () => void; onMove: (x: number, y: number) => void; onMin: () => void; onClose: () => void; children: ReactNode;
}) {
  const def = WIDGETS[w.id];
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // Keep the window on screen when the viewport changes (rotation, panel resolution).
  useEffect(() => {
    const fit = () => { const r = ref.current?.getBoundingClientRect(); if (!r) return; const x = Math.min(Math.max(8, w.x), window.innerWidth - Math.min(r.width, window.innerWidth) - 8); const y = Math.min(Math.max(8, w.y), window.innerHeight - 56); if (x !== w.x || y !== w.y) onMove(x, y); };
    fit(); window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit);
  }, [w.x, w.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const startDrag = (e: React.PointerEvent) => {
    if (phone) return;
    e.preventDefault(); onFront(); setDragging(true);
    const r = ref.current!.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
    const move = (ev: PointerEvent) => onMove(ev.clientX - ox, ev.clientY - oy);
    const up = () => { setDragging(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const style: React.CSSProperties = phone
    ? { left: 0, right: 0, bottom: 0, zIndex: 35 + w.z, maxHeight: '75dvh' }
    // Above the sidebar (30) so a tool in use is never hidden; below dialogs (50).
    : { left: w.x, top: w.y, width: `min(calc(${def.width}px * var(--ui-scale)), calc(100vw - 16px))`, zIndex: Math.min(48, 31 + w.z), maxHeight: 'calc(100dvh - 24px)' };
  return (
    <div ref={ref} role="dialog" aria-modal="false" aria-label={def.title} onPointerDown={onFront}
      className={cx('fixed tray flex flex-col overflow-hidden slide-in-up', phone && 'rounded-b-none', dragging && 'shadow-lg')} style={style}>
      <div className="flex items-center gap-1.5 pl-1 pr-1.5 h-11 border-b border-line flex-none bg-surface">
        <button type="button" aria-label={`Move ${def.title}`} className={cx('icon-btn touch-none', !phone && 'cursor-grab')} onPointerDown={startDrag}><GripHorizontal /></button>
        <span className="text-primary [&>svg]:w-4 [&>svg]:h-4">{def.icon}</span>
        <span className="font-semibold text-sm flex-1 truncate">{def.title}</span>
        <IconButton label={w.min ? 'Expand' : 'Minimise'} onClick={onMin}>{w.min ? <ChevronDown /> : <ChevronUp />}</IconButton>
        <IconButton label={`Close ${def.title}`} onClick={onClose}><X /></IconButton>
      </div>
      {!w.min && <div className="overflow-auto scroll-thin min-h-0">{children}</div>}
    </div>
  );
}
