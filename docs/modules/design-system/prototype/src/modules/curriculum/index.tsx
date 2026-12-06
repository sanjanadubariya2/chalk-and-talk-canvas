/**
 * Prototype of @cat/curriculum: library (courses, units, lessons), the honest empty catalogue,
 * the PDF reader with page-range selection, and the curriculum/pdf-page element renderer.
 * Pages are drawn from fictional fixture content; production rasterises real PDFs with pdf.js in a worker.
 */
import {
  ArrowLeft, BookOpen, Check, ChevronRight, Clock, ExternalLink, FileText, Library as LibraryIcon, Minus, Plus,
  PanelsTopLeft, Presentation, Search, Target,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { registerCustomElement } from '../canvas-engine/render';
import { uid, type Board, type El } from '../canvas-engine/model';
import { Button, cx, EmptyState, IconButton, ProtoTag, Segmented, Tabs, useMediaQuery } from '../ui';
import { COURSES, findLesson, WORKSHEET, WORKSHEET_PAGES, type Course, type Lesson, type Resource } from '../../prototype-data';

export const PAGE_W = 420, PAGE_H = 594; // A4 ratio, world units

/* ---------- Page range parsing (mirrors the A5-T0 pure function) ---------- */
export function parseRange(input: string, max: number): { pages: number[]; error?: string } {
  const set = new Set<number>();
  for (const part of input.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part);
    if (!m) return { pages: [], error: `"${part}" is not a page or range. Use numbers like 1-3, 5.` };
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b > max || a > b) return { pages: [], error: `Pages must be between 1 and ${max}.` };
    for (let i = a; i <= b; i++) set.add(i);
  }
  return { pages: [...set].sort((x, y) => x - y) };
}
export const formatRange = (pages: number[]) => {
  const out: string[] = []; let i = 0;
  while (i < pages.length) { let j = i; while (j + 1 < pages.length && pages[j + 1] === pages[j]! + 1) j++; out.push(i === j ? `${pages[i]}` : `${pages[i]}-${pages[j]}`); i = j + 1; }
  return out.join(', ');
};

/* ---------- Worksheet page (SVG), shared by reader and the pdf-page element ---------- */
export function WorksheetPage({ n, x = 0, y = 0 }: { n: number; x?: number; y?: number }) {
  const pg = WORKSHEET_PAGES[n - 1];
  if (!pg) return null;
  const ink = '#1f2624';
  return (
    <g transform={`translate(${x} ${y})`} style={{ fontFamily: 'var(--font-ui)' }}>
      <rect width={PAGE_W} height={PAGE_H} fill="#ffffff" stroke="#c9d0cd" />
      <rect width={PAGE_W} height={8} fill="#1d5c50" />
      <text x={32} y={pg.kind === 'cover' ? 220 : 64} fontSize={pg.kind === 'cover' ? 30 : 20} fontWeight={700} fill={ink} style={{ fontFamily: 'var(--font-display)' }}>{pg.heading}</text>
      {pg.lines.map((l, i) => (
        <text key={i} x={32} y={(pg.kind === 'cover' ? 262 : 104) + i * (pg.kind === 'questions' ? 52 : 34)} fontSize={pg.kind === 'cover' ? 15 : 14} fill={pg.kind === 'cover' && i === 1 ? '#66726f' : ink}>{l}</text>
      ))}
      {pg.kind === 'diagram' && [0, 1, 2, 3].map((r) => (
        <g key={r} transform={`translate(32 ${240 + r * 70})`}>
          {(() => { const n = [2, 4, 4, 8][r]!; return Array.from({ length: n }, (_, i) => (
            <rect key={i} x={(i * 356) / n} width={356 / n} height={44} fill="none" stroke={ink} strokeWidth={1.4} />
          )); })()}
        </g>
      ))}
      {pg.kind === 'questions' && pg.lines.map((_, i) => <line key={i} x1={200} x2={380} y1={112 + i * 52} y2={112 + i * 52} stroke="#c9d0cd" />)}
      <text x={PAGE_W - 32} y={PAGE_H - 24} fontSize={11} textAnchor="end" fill="#66726f">Page {n} · Fixture Press (prototype data)</text>
    </g>
  );
}

registerCustomElement('curriculum/pdf-page', (el) => {
  if (el.customType !== 'curriculum/pdf-page') return null;
  return <g transform={`translate(${el.x} ${el.y}) scale(${el.w / PAGE_W})`}><WorksheetPage n={el.pageNumber} /></g>;
});

export function pdfPageElements(resourceId: string, pages: number[], originX = 120, originY = 120): El[] {
  return pages.map((n, i) => ({ id: uid('pdf'), type: 'custom', customType: 'curriculum/pdf-page', resourceId, pageNumber: n, x: originX + i * (PAGE_W + 40), y: originY, w: PAGE_W, h: PAGE_H }));
}

const ALL_RESOURCES: Resource[] = (() => {
  const m = new Map<string, Resource>();
  for (const c of COURSES) for (const u of c.units) for (const l of u.lessons) for (const r of l.resources) m.set(r.id, r);
  return [...m.values()];
})();
export const findResource = (id: string) => ALL_RESOURCES.find((r) => r.id === id) ?? WORKSHEET;

/* ---------- Library screen ---------- */
const STATUS: Record<Lesson['status'], { label: string; cls: string }> = {
  taught: { label: 'Taught', cls: 'badge' }, next: { label: 'Up next', cls: 'badge-chalk' }, planned: { label: 'Planned', cls: 'badge-info' },
};

export function LibraryScreen({ lessonId, tab = 'courses', onTab, onOpenLesson, onOpenBoard, onCreateBoardForLesson, onOpenReader }: {
  lessonId?: string; tab?: 'courses' | 'catalogue'; onTab: (t: 'courses' | 'catalogue') => void;
  onOpenLesson: (id: string) => void; onOpenBoard: (boardId: string) => void; onCreateBoardForLesson: (l: Lesson) => void; onOpenReader: (resourceId: string) => void;
}) {
  const found = findLesson(lessonId);
  const [courseId, setCourseId] = useState(found?.course.id ?? COURSES[0]!.id);
  useEffect(() => { if (found) setCourseId(found.course.id); }, [found?.course.id]); // eslint-disable-line
  const course = COURSES.find((c) => c.id === courseId)!;
  const wide = useMediaQuery('(min-width: 1180px)');
  const lesson = found?.lesson;

  return (
    <div className="grid gap-5 pb-10">
      <div className="flex flex-wrap items-end gap-3 justify-between">
        <div className="grid gap-1">
          <h1 className="text-3xl">Library</h1>
          <p className="text-ink-2 text-sm">Courses, lessons and the documents you teach from.</p>
        </div>
        <ProtoTag>Fictional sample courses</ProtoTag>
      </div>
      <Tabs.Root value={tab} onValueChange={(v) => onTab(v as 'courses' | 'catalogue')}>
        <Tabs.List className="tab-list" aria-label="Library sections">
          <Tabs.Trigger className="tab" value="courses"><PanelsTopLeft className="w-4 h-4" />My courses</Tabs.Trigger>
          <Tabs.Trigger className="tab" value="catalogue"><LibraryIcon className="w-4 h-4" />Textbook catalogue</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="courses" className="pt-5 outline-none">
          <div className={cx('grid gap-5 items-start', wide ? 'grid-cols-[240px_minmax(0,1fr)_380px]' : 'grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]')}>
            <nav aria-label="Courses" className="grid gap-1.5">
              <div className="eyebrow px-1 pb-1">Courses</div>
              {COURSES.map((c) => (
                <button key={c.id} type="button" onClick={() => setCourseId(c.id)} aria-current={c.id === courseId}
                  className={cx('text-left rounded-md px-3 py-2.5 grid gap-0.5 border', c.id === courseId ? 'bg-surface border-line shadow-sm' : 'border-transparent hover:bg-surface-2')}>
                  <span className="flex items-center gap-2 font-semibold text-sm"><span className="w-2.5 h-2.5 rounded-full flex-none" style={{ background: c.color }} />{c.title}</span>
                  <span className="text-xs text-ink-3 pl-[18px]">{c.level} · {c.units.reduce((n, u) => n + u.lessons.length, 0)} lessons</span>
                </button>
              ))}
              <Button variant="ghost" size="sm" icon={<Plus />} className="justify-start mt-1" disabled title="Course editing arrives with A5-T1">New course</Button>
            </nav>
            <CourseOutline course={course} selected={lesson?.id} onSelect={onOpenLesson} />
            {(wide || lesson) && (
              <div className={cx(!wide && 'md:col-span-2')}>
                {lesson
                  ? <LessonDetail lesson={lesson} onOpenBoard={onOpenBoard} onCreateBoard={onCreateBoardForLesson} onOpenReader={onOpenReader} />
                  : <div className="card p-2"><EmptyState icon={<BookOpen />} title="Pick a lesson" body="Lesson objectives, notes, board and resources appear here." /></div>}
              </div>
            )}
          </div>
        </Tabs.Content>
        <Tabs.Content value="catalogue" className="pt-5 outline-none">
          <div className="card">
            <EmptyState tone="unavailable" icon={<LibraryIcon />} title="No catalogue source configured"
              body={<>Textbook records appear here once your school connects an authorised catalogue source. Chalk-and-Talk does not ship or invent textbook data. <br /><br />Until then, upload your own PDFs from a lesson.</>}
              action={<Button icon={<ExternalLink />} disabled>Ask your administrator</Button>} />
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function CourseOutline({ course, selected, onSelect }: { course: Course; selected?: string; onSelect: (id: string) => void }) {
  return (
    <section aria-label={`${course.title} outline`} className="grid gap-4 min-w-0">
      <div className="flex items-center gap-3">
        <h2 className="text-xl flex-1 min-w-0">{course.title}</h2>
        <span className="badge">{course.subject}</span>
      </div>
      {course.units.map((u) => (
        <div key={u.id} className="card overflow-hidden">
          <div className="px-4 py-2.5 bg-surface-2 border-b border-line font-semibold text-sm flex items-center justify-between">
            {u.title}<span className="text-xs text-ink-3 font-normal tabular">{u.lessons.reduce((n, l) => n + l.minutes, 0)} min</span>
          </div>
          <ol className="divide-y divide-[var(--c-line)]">
            {u.lessons.map((l, i) => (
              <li key={l.id}>
                <button type="button" onClick={() => onSelect(l.id)} aria-current={l.id === selected}
                  className={cx('w-full text-left px-4 min-h-[56px] py-2 flex items-center gap-3 hover:bg-surface-2', l.id === selected && 'bg-primary-soft')}>
                  <span className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold tabular bg-surface-2 border border-line flex-none">
                    {l.status === 'taught' ? <Check className="w-3.5 h-3.5 text-success" /> : i + 1}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-sm truncate">{l.title}</span>
                    <span className="flex items-center gap-3 text-xs text-ink-3">
                      <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{l.minutes} min</span>
                      {l.boardId && <span className="inline-flex items-center gap-1"><Presentation className="w-3 h-3" />Board</span>}
                      {l.resources.length > 0 && <span className="inline-flex items-center gap-1"><FileText className="w-3 h-3" />{l.resources.length}</span>}
                    </span>
                  </span>
                  <span className={cx('badge', STATUS[l.status].cls)}>{STATUS[l.status].label}</span>
                  <ChevronRight className="w-4 h-4 text-ink-3" />
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

export function LessonDetail({ lesson, onOpenBoard, onCreateBoard, onOpenReader, compact }: {
  lesson: Lesson; onOpenBoard?: (id: string) => void; onCreateBoard?: (l: Lesson) => void; onOpenReader: (rid: string) => void; compact?: boolean;
}) {
  return (
    <article className={cx('grid gap-5', !compact && 'card p-5')} aria-label={`Lesson: ${lesson.title}`}>
      <div className="grid gap-2">
        <div className="flex items-center gap-2 flex-wrap"><span className={cx('badge', STATUS[lesson.status].cls)}>{STATUS[lesson.status].label}</span><span className="badge"><Clock className="w-3 h-3" />{lesson.minutes} min</span></div>
        <h2 className="text-2xl">{lesson.title}</h2>
      </div>
      {onOpenBoard && (
        <div className="grid gap-2">
          {lesson.boardId
            ? <Button variant="primary" size="lg" icon={<Presentation />} onClick={() => onOpenBoard(lesson.boardId!)}>Open lesson board</Button>
            : <Button variant="primary" size="lg" icon={<Plus />} onClick={() => onCreateBoard?.(lesson)}>Create board for lesson</Button>}
        </div>
      )}
      <section className="grid gap-2">
        <h3 className="eyebrow flex items-center gap-1.5"><Target className="w-3.5 h-3.5" />Objectives</h3>
        <ul className="grid gap-1.5">{lesson.objectives.map((o) => <li key={o} className="text-sm flex gap-2"><Check className="w-4 h-4 text-success flex-none mt-0.5" />{o}</li>)}</ul>
      </section>
      {lesson.notes && <section className="grid gap-2"><h3 className="eyebrow">Teacher notes</h3><p className="text-sm text-ink-2" style={{ maxWidth: '62ch' }}>{lesson.notes}</p></section>}
      <section className="grid gap-2">
        <h3 className="eyebrow">Resources</h3>
        {lesson.resources.length === 0 && <p className="text-sm text-ink-3">No resources yet.</p>}
        {lesson.resources.map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-md border border-line p-2.5">
            <span className="w-10 h-12 rounded-xs bg-danger-soft text-danger grid place-items-center text-[10px] font-bold flex-none">PDF</span>
            <span className="flex-1 min-w-0"><span className="block text-sm font-semibold truncate">{r.title}</span><span className="text-xs text-ink-3">{r.pages} pages</span></span>
            <Button size="sm" icon={<BookOpen />} onClick={() => onOpenReader(r.id)}>Open</Button>
          </div>
        ))}
        <Button variant="ghost" size="sm" icon={<Plus />} className="justify-self-start" disabled title="Uploads arrive with A5-T2/A5-T3">Upload PDF or image</Button>
      </section>
    </article>
  );
}

/* ---------- Reader ---------- */
export function ReaderScreen({ resourceId, boards, targetBoardId, onBack, onInsert }: {
  resourceId: string; boards: Board[]; targetBoardId?: string; onBack: () => void;
  onInsert: (boardId: string, pages: number[], mode: 'current' | 'new-pages') => void;
}) {
  const res = findResource(resourceId);
  const total = WORKSHEET_PAGES.length;
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [rangeText, setRangeText] = useState('1-3');
  const [mode, setMode] = useState<'current' | 'new-pages'>('current');
  const [boardId, setBoardId] = useState(targetBoardId ?? boards[0]?.id ?? '');
  const parsed = useMemo(() => parseRange(rangeText, total), [rangeText, total]);
  const narrow = !useMediaQuery('(min-width: 900px)');
  const toggle = (n: number) => {
    const s = new Set(parsed.pages); if (s.has(n)) s.delete(n); else s.add(n);
    setRangeText(formatRange([...s].sort((a, b) => a - b)));
  };
  return (
    <div className="h-full flex flex-col bg-bg">
      <header className="flex items-center gap-2 px-3 min-h-[60px] border-b border-line bg-surface flex-none" style={{ paddingLeft: 'max(12px, env(safe-area-inset-left))', paddingRight: 'max(12px, env(safe-area-inset-right))' }}>
        <IconButton label="Back" onClick={onBack}><ArrowLeft /></IconButton>
        <div className="flex-1 min-w-0">
          <h1 className="text-md font-semibold truncate font-ui">{res.title}</h1>
          <div className="text-xs text-ink-3">{res.source}</div>
        </div>
        <span className="text-sm tabular text-ink-2 hidden sm:block">Page {current} of {total}</span>
        <div className="flex items-center gap-1 border-l border-line pl-2 ml-1">
          <IconButton label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}><Minus /></IconButton>
          <span className="text-xs tabular w-10 text-center">{Math.round(zoom * 100)}%</span>
          <IconButton label="Zoom in" onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}><Plus /></IconButton>
        </div>
      </header>
      <div className={cx('flex-1 min-h-0 flex', narrow ? 'flex-col' : 'flex-row')}>
        <nav aria-label="Pages" className={cx('bg-surface border-line flex-none overflow-auto scroll-thin', narrow ? 'border-b flex gap-3 p-3' : 'border-r w-[168px] grid content-start gap-4 p-4')}>
          {WORKSHEET_PAGES.map((_, i) => {
            const n = i + 1, picked = parsed.pages.includes(n);
            return (
              <div key={n} className="grid gap-1.5 justify-items-center flex-none">
                <button type="button" onClick={() => setCurrent(n)} aria-label={`Show page ${n}`} aria-current={n === current}
                  className={cx('rounded-xs overflow-hidden border-2 block', n === current ? 'border-primary' : 'border-transparent')}>
                  <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} width={narrow ? 64 : 120}><WorksheetPage n={n} /></svg>
                </button>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input id={`pick-${n}`} type="checkbox" checked={picked} onChange={() => toggle(n)} className="w-4 h-4 accent-[var(--c-primary)]" />
                  {n}
                </label>
              </div>
            );
          })}
        </nav>
        <main className="flex-1 min-h-0 min-w-0 overflow-auto scroll-thin grid place-items-start justify-center p-6">
          <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} width={PAGE_W * 1.3 * zoom} className="shadow-lg max-w-none" role="img" aria-label={`Page ${current}`}><WorksheetPage n={current} /></svg>
        </main>
        <aside aria-label="Insert onto a board" className={cx('bg-surface border-line flex-none grid content-start gap-4 p-4', narrow ? 'border-t' : 'border-l w-[320px]')}>
          <h2 className="text-lg">Put pages on a board</h2>
          <div className="field">
            <label htmlFor="range" className="field-label">Pages</label>
            <input id="range" className="input font-mono" value={rangeText} onChange={(e) => setRangeText(e.target.value)} aria-invalid={!!parsed.error} aria-describedby="range-hint" />
            {parsed.error ? <span id="range-hint" className="field-error">{parsed.error}</span>
              : <span id="range-hint" className="field-hint">{parsed.pages.length} of {total} pages selected. Tick pages or type ranges like 1-3, 5.</span>}
          </div>
          <div className="field">
            <label htmlFor="target-board" className="field-label">Board</label>
            <select id="target-board" className="input" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
              {boards.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Place on</span>
            <Segmented label="Placement" value={mode} onChange={setMode} options={[{ value: 'current', label: 'Current page' }, { value: 'new-pages', label: 'New pages' }]} />
            <span className="field-hint">{mode === 'current' ? 'Pages are laid out side by side on the page you are viewing.' : 'Each PDF page becomes its own board page.'}</span>
          </div>
          <Button variant="primary" size="lg" disabled={!!parsed.error || parsed.pages.length === 0 || !boardId}
            onClick={() => onInsert(boardId, parsed.pages, mode)}>
            Insert {parsed.pages.length} {parsed.pages.length === 1 ? 'page' : 'pages'}
          </Button>
          <p className="text-xs text-ink-3">You can write on inserted pages. The PDF itself is never changed.</p>
        </aside>
      </div>
    </div>
  );
}

/* ---------- Board side panel: the current lesson ---------- */
export function LessonPanelBody({ lessonId, onOpenReader, onOpenLibrary }: { lessonId?: string; onOpenReader: (rid: string) => void; onOpenLibrary: () => void }) {
  const found = findLesson(lessonId);
  const [q, setQ] = useState('');
  if (!found) return (
    <EmptyState icon={<BookOpen />} title="This board is not linked to a lesson" body="Link it to a lesson to keep objectives, notes and worksheets one tap away while you teach."
      action={<Button icon={<Search />} onClick={onOpenLibrary}>Browse library</Button>} />
  );
  return (
    <div className="grid gap-4 p-4">
      <div className="text-xs text-ink-3 flex items-center gap-1 flex-wrap">{found.course.title}<ChevronRight className="w-3 h-3" />{found.unit.title.split(' · ')[1]}</div>
      <LessonDetail lesson={found.lesson} onOpenReader={onOpenReader} compact />
      <label className="relative block">
        <span className="sr-only">Search the library</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
        <input id="lesson-search" className="input pl-9" placeholder="Search all courses" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onOpenLibrary()} />
      </label>
    </div>
  );
}
