import { ArrowRight, BookOpen, Clock, Copy, LayoutGrid, MoreVertical, Pencil, Plus, Presentation, Search, Target, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Pattern, Surface } from '../canvas-engine/model';
import { PageThumb, PatternDefs } from '../canvas-engine/render';
import { SURFACES, surfaceStyle } from '../canvas-engine/surfaces';
import { Button, cx, Dialog, EmptyState, Menu, ProtoTag, Segmented, useToast } from '../ui';
import { COURSES, findLesson, PROTO_USER } from '../../prototype-data';
import { relTime, useNav, useStore, useT } from './store';

export const TEMPLATES: { id: string; name: string; pattern: Pattern; surface: Surface; hint: string }[] = [
  { id: 'blank', name: 'Blank', pattern: 'none', surface: 'paper', hint: 'Plain paper' },
  { id: 'grid', name: 'Squared', pattern: 'grid', surface: 'paper', hint: 'Maths and graphs' },
  { id: 'dots', name: 'Dot grid', pattern: 'dots', surface: 'paper', hint: 'Diagrams' },
  { id: 'lines', name: 'Lined', pattern: 'lines', surface: 'paper', hint: 'Handwriting' },
  { id: 'staff', name: 'Music staff', pattern: 'music-staff', surface: 'paper', hint: 'Notation' },
  { id: 'graphite', name: 'Graphite', pattern: 'grid', surface: 'graphite', hint: 'Dark, near-white ink' },
  { id: 'chalk', name: 'Chalkboard', pattern: 'none', surface: 'chalkboard', hint: 'Warm white chalk' },
];

/** Drawn from the same surface data as the board, so a template looks exactly like the page it creates. */
function TemplateSwatch({ t, className }: { t: (typeof TEMPLATES)[number]; className?: string }) {
  const id = `tpl-${t.id}`;
  return (
    <svg viewBox="0 0 160 100" className={className} style={surfaceStyle(t.surface)} aria-hidden="true">
      <defs><PatternDefs id={id} pattern={t.pattern} transform="scale(0.5)" /></defs>
      <rect width={160} height={100} fill={SURFACES[t.surface].bg} />
      {t.pattern !== 'none' && <rect width={160} height={100} fill={`url(#${id})`} />}
      <path d="M 30 62 q 20 -26 40 0 t 40 0" stroke={SURFACES[t.surface].ink} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.85} />
    </svg>
  );
}

export function NewBoardDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: { lessonId?: string; title?: string } }) {
  const { createBoard } = useStore();
  const go = useNav();
  const [title, setTitle] = useState(preset?.title ?? '');
  const [tpl, setTpl] = useState('grid');
  const [lessonId, setLessonId] = useState(preset?.lessonId ?? '');
  const [touched, setTouched] = useState(false);
  const invalid = touched && title.trim().length === 0;
  const submit = () => {
    if (!title.trim()) { setTouched(true); return; }
    const t = TEMPLATES.find((x) => x.id === tpl)!;
    const b = createBoard({ title: title.trim(), pattern: t.pattern, surface: t.surface, lessonId: lessonId || undefined, subject: findLesson(lessonId)?.course.subject });
    onOpenChange(false);
    go({ name: 'board', id: b.id });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New board" description="Pick a starting page. You can change backgrounds per page later." size="lg"
      footer={<><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" onClick={submit}>Create and open</Button></>}>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="field">
          <label htmlFor="nb-title" className="field-label">Title</label>
          <input id="nb-title" autoFocus className="input" placeholder="For example: Photosynthesis recap" value={title}
            onChange={(e) => setTitle(e.target.value)} onBlur={() => setTouched(true)} aria-invalid={invalid} aria-describedby="nb-title-msg" />
          {invalid ? <span id="nb-title-msg" className="field-error">Give the board a title so you can find it later.</span>
            : <span id="nb-title-msg" className="field-hint">Up to 200 characters.</span>}
        </div>
        <fieldset className="grid gap-2">
          <legend className="field-label mb-2">Starting page</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {TEMPLATES.map((t) => (
              <label key={t.id} className={cx('card card-interactive p-2 grid gap-2', tpl === t.id && '!border-primary ring-2 ring-[var(--c-primary-soft)]')}>
                <input type="radio" name="tpl" value={t.id} checked={tpl === t.id} onChange={() => setTpl(t.id)} className="sr-only" />
                <TemplateSwatch t={t} className="w-full rounded-sm border border-line block" />
                <span className="grid"><span className="text-sm font-semibold">{t.name}</span><span className="text-xs text-ink-3">{t.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="nb-lesson" className="field-label">Link to a lesson <span className="font-normal text-ink-3">(optional)</span></label>
          <select id="nb-lesson" className="input" value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
            <option value="">Not linked</option>
            {COURSES.map((c) => <optgroup key={c.id} label={c.title}>{c.units.flatMap((u) => u.lessons).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}
          </select>
        </div>
      </form>
    </Dialog>
  );
}

export function Home() {
  const t = useT();
  const { boards, prefs, deleteBoard, createBoard, setPref } = useStore();
  const go = useNav();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [newOpen, setNewOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const shown = prefs.emptyHome ? [] : boards;
  const list = useMemo(() => {
    const f = shown.filter((b) => b.title.toLowerCase().includes(q.toLowerCase()));
    return sort === 'recent' ? [...f].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [...f].sort((a, b) => a.title.localeCompare(b.title));
  }, [shown, q, sort]);
  const next = findLesson('l-2-3')!;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const toDelete = boards.find((b) => b.id === confirmDelete);

  const quickCreate = (tid: string) => {
    const t = TEMPLATES.find((x) => x.id === tid)!;
    const b = createBoard({ title: `Untitled ${t.name.toLowerCase()} board`, pattern: t.pattern, surface: t.surface });
    go({ name: 'board', id: b.id });
  };

  return (
    <div className="grid gap-8 pb-12">
      <header className="flex flex-wrap items-end gap-4 justify-between">
        <div className="grid gap-1">
          <span className="text-sm text-ink-3 flex items-center gap-2">{PROTO_USER.school}<ProtoTag>Sample teacher</ProtoTag></span>
          <h1 className="text-3xl md:text-4xl">{greeting}, {PROTO_USER.name.split(' ')[0]}</h1>
        </div>
        <Button variant="primary" size="lg" icon={<Plus />} onClick={() => setNewOpen(true)}>{t('home.new')}</Button>
      </header>

      {!prefs.emptyHome && (
        <section aria-labelledby="next-h" className="card overflow-hidden grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="p-5 md:p-6 grid gap-4 content-start">
            <div className="flex items-center gap-2"><span className="badge badge-chalk">Up next</span><span className="text-xs text-ink-3">{next.course.title} · {next.unit.title}</span></div>
            <h2 id="next-h" className="text-2xl">{next.lesson.title}</h2>
            <div className="flex flex-wrap gap-4 text-sm text-ink-2">
              <span className="inline-flex items-center gap-1.5"><Clock className="w-4 h-4" />{next.lesson.minutes} minutes</span>
              <span className="inline-flex items-center gap-1.5"><Target className="w-4 h-4" />{next.lesson.objectives.length} objectives</span>
              <span className="inline-flex items-center gap-1.5"><BookOpen className="w-4 h-4" />{next.lesson.resources.length} resources</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="primary" icon={<Presentation />} onClick={() => go({ name: 'board', id: next.lesson.boardId! })}>Open lesson board</Button>
              <Button icon={<BookOpen />} onClick={() => go({ name: 'library', lessonId: next.lesson.id })}>Lesson plan</Button>
            </div>
          </div>
          <button type="button" onClick={() => go({ name: 'board', id: next.lesson.boardId! })} aria-label={`Open ${next.lesson.title} board`}
            className="block min-h-[180px] border-t md:border-t-0 md:border-l border-line bg-canvas">
            {boards.find((b) => b.id === next.lesson.boardId) && <PageThumb page={boards.find((b) => b.id === next.lesson.boardId)!.pages[0]!} idPrefix="next" className="w-full h-full block" />}
          </button>
        </section>
      )}

      <section aria-labelledby="start-h" className="grid gap-3">
        <h2 id="start-h" className="text-lg font-ui font-semibold">{t('home.start')}</h2>
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-3">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" onClick={() => quickCreate(t.id)} className="card card-interactive p-2 grid gap-2 text-left">
              <TemplateSwatch t={t} className="w-full rounded-sm border border-line block" />
              <span className="text-sm font-semibold px-0.5">{t.name}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="recent-h" className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="recent-h" className="text-lg font-ui font-semibold flex-1">{t('home.yours')}</h2>
          <label className="relative block w-full sm:w-64 order-last sm:order-none">
            <span className="sr-only">Search boards</span>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
            <input id="board-search" className="input pl-9" placeholder="Search boards" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <Segmented label="Sort boards" value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Recent' }, { value: 'name', label: 'A–Z' }]} />
        </div>
        {shown.length === 0 ? (
          <div className="card">
            <EmptyState icon={<LayoutGrid />} title="Your boards will live here"
              body="Create a board for your next lesson, or start from a lesson in the library so its worksheets are one tap away."
              action={<div className="flex flex-wrap gap-2 justify-center"><Button variant="primary" icon={<Plus />} onClick={() => setNewOpen(true)}>{t('home.new')}</Button><Button icon={<BookOpen />} onClick={() => go({ name: 'library' })}>Open library</Button></div>} />
            {prefs.emptyHome && <p className="text-center text-xs text-ink-3 pb-4">Prototype: showing the first-run state. <button className="underline font-semibold" onClick={() => setPref('emptyHome', false)}>Show sample boards</button></p>}
          </div>
        ) : list.length === 0 ? (
          <p className="text-sm text-ink-2 py-6">No boards match “{q}”. <button className="underline font-semibold" onClick={() => setQ('')}>Clear search</button></p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-4">
            {list.map((b) => {
              const lesson = findLesson(b.lessonId);
              return (
                <li key={b.id} className="card card-interactive overflow-hidden grid relative group">
                  <button type="button" onClick={() => go({ name: 'board', id: b.id })} className="text-left grid" aria-label={`Open ${b.title}`}>
                    <span className="block aspect-[16/10] border-b border-line bg-canvas overflow-hidden">
                      <PageThumb page={b.pages[0]!} idPrefix={`thumb-${b.id}`} className="w-full h-full block" />
                    </span>
                    <span className="p-3 grid gap-1">
                      <span className="font-semibold text-sm truncate pr-8">{b.title}</span>
                      <span className="text-xs text-ink-3 flex items-center gap-2 flex-wrap">
                        <span>{relTime(b.updatedAt)}</span><span aria-hidden="true">·</span><span>{b.pages.length} {b.pages.length === 1 ? 'page' : 'pages'}</span>
                        {lesson && <span className="badge !py-0">{lesson.lesson.title}</span>}
                      </span>
                    </span>
                  </button>
                  <div className="absolute right-1.5 bottom-[calc(var(--target)*0.45)]">
                    <Menu.Root>
                      <Menu.Trigger asChild><button type="button" className="icon-btn" aria-label={`Actions for ${b.title}`}><MoreVertical /></button></Menu.Trigger>
                      <Menu.Content>
                        <Menu.Item onSelect={() => go({ name: 'board', id: b.id })}><ArrowRight />Open</Menu.Item>
                        <Menu.Item onSelect={() => toast('Rename from the board title, top left of the board')}><Pencil />Rename</Menu.Item>
                        <Menu.Item disabled><Copy />Duplicate<span className="ml-auto text-xs text-ink-3">A3-T6</span></Menu.Item>
                        <Menu.Separator />
                        <Menu.Item onSelect={() => setConfirmDelete(b.id)} className="!text-danger [&>svg]:!text-danger"><Trash2 />Delete…</Menu.Item>
                      </Menu.Content>
                    </Menu.Root>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <NewBoardDialog key={String(newOpen)} open={newOpen} onOpenChange={setNewOpen} />
      <Dialog open={!!toDelete} onOpenChange={(o) => !o && setConfirmDelete(null)} title={`Delete “${toDelete?.title ?? ''}”?`}
        description="The board and all its pages are removed. Lessons linked to it stay, without a board."
        footer={<><Button onClick={() => setConfirmDelete(null)}>Keep board</Button><Button variant="danger" icon={<Trash2 />} onClick={() => { deleteBoard(confirmDelete!); setConfirmDelete(null); toast('Board deleted'); }}>Delete board</Button></>} />
    </div>
  );
}
