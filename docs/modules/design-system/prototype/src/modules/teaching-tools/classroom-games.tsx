/**
 * Classroom activities that work with no student devices: quiz cards with reveal, a show-of-hands poll,
 * a spin wheel and a word guess. Collecting answers from student devices needs a realtime backend,
 * which is not in phase 1, and the windows say so.
 */
import { Check, ChevronLeft, ChevronRight, Eye, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx, Segmented } from '../ui';
import { buildBarChart, lookFor, R, T, wrapText } from './builders';
import type { El } from '../canvas-engine/model';

const NoDevices = ({ what }: { what: string }) => <p className="text-xs text-ink-3">{what} Collecting answers from student devices needs a live classroom backend, which is not part of phase 1.</p>;

/* ---------------- Quiz ---------------- */
interface Q { q: string; options: string[]; correct: number }
const LETTERS = ['A', 'B', 'C', 'D'];
export function QuizBody({ api }: { api: BoardApi }) {
  const [qs, setQs] = useState<Q[]>([{ q: 'Which fraction is equal to 3/4?', options: ['6/8', '4/6', '3/8', '9/16'], correct: 0 }]);
  const [i, setI] = useState(0);
  const [mode, setMode] = useState<'edit' | 'show'>('edit');
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const q = qs[i]!;
  const upd = (p: Partial<Q>) => setQs((all) => all.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const go = (k: number) => { setI(k); setPicked(null); setRevealed(false); };
  const look = lookFor(api.ink, api.surface);
  const card = (): El[] => {
    const els: El[] = [T(wrapText(q.q, 760, 34), 0, 34, 34, look.ink, { bold: true })];
    const qh = wrapText(q.q, 760, 34).split('\n').length * 42;
    q.options.forEach((o, k) => { if (!o.trim()) return; const x = (k % 2) * 400, y = qh + 30 + Math.floor(k / 2) * 96; const c = look.palette[k % look.palette.length]!;
      els.push(R(x, y, 380, 80, c, { shape: 'rounded', fill: look.tint(c) }), T(`${LETTERS[k]}   ${o}`, x + 24, y + 50, 28, look.ink)); });
    return els;
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="flex items-center gap-2">
        <Segmented label="Quiz mode" value={mode} onChange={(v) => { setMode(v as 'edit' | 'show'); setPicked(null); setRevealed(false); }} options={[{ value: 'edit', label: 'Write' }, { value: 'show', label: 'Ask the class' }]} />
        <span className="ml-auto text-xs text-ink-3 tabular">Question {i + 1} of {qs.length}</span>
      </div>
      {mode === 'edit' ? (
        <div className="grid gap-2">
          <textarea id="quiz-q" aria-label="Question" className="input text-sm min-h-[64px]" value={q.q} onChange={(e) => upd({ q: e.target.value })} />
          {q.options.map((o, k) => (
            <div key={k} className="flex items-center gap-2">
              <button type="button" role="radio" aria-checked={q.correct === k} aria-label={`Mark ${LETTERS[k]} as the correct answer`} onClick={() => upd({ correct: k })}
                className={cx('w-8 h-8 rounded-full border-2 grid place-items-center text-sm font-bold flex-none', q.correct === k ? 'border-success bg-success-soft text-success' : 'border-line')}>{q.correct === k ? <Check className="w-4 h-4" /> : LETTERS[k]}</button>
              <input aria-label={`Option ${LETTERS[k]}`} className="input text-sm flex-1" value={o} onChange={(e) => upd({ options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />
            </div>
          ))}
          <p className="text-xs text-ink-3">Tap a letter to mark the correct answer.</p>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" icon={<Plus />} onClick={() => { setQs((a) => [...a, { q: '', options: ['', '', '', ''], correct: 0 }]); go(qs.length); }}>New question</Button>
            <Button size="sm" variant="ghost" icon={<Trash2 />} disabled={qs.length < 2} onClick={() => { setQs((a) => a.filter((_, k) => k !== i)); go(Math.max(0, i - 1)); }}>Delete</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-xl font-semibold leading-snug">{q.q}</p>
          <div className="grid grid-cols-2 gap-2">
            {q.options.map((o, k) => o.trim() && (
              <button key={k} type="button" onClick={() => setPicked(k)} aria-pressed={picked === k}
                className={cx('rounded-lg border-2 p-3 text-left text-base font-semibold min-h-target', revealed && k === q.correct ? 'border-success bg-success-soft' : revealed && picked === k ? 'border-danger bg-danger-soft' : picked === k ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2')}>
                <span className="text-ink-3 mr-2">{LETTERS[k]}</span>{o}{revealed && k === q.correct && <Check className="inline w-5 h-5 ml-2 text-success" />}
              </button>
            ))}
          </div>
          <Button variant="primary" icon={<Eye />} onClick={() => setRevealed(true)} disabled={revealed}>Reveal answer</Button>
          {revealed && <p className="text-sm font-semibold" role="status">Answer: {LETTERS[q.correct]}, {q.options[q.correct]}</p>}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button size="sm" variant="ghost" icon={<ChevronLeft />} disabled={i === 0} onClick={() => go(i - 1)}>Previous</Button>
        <Button size="sm" variant="ghost" disabled={i === qs.length - 1} onClick={() => go(i + 1)}>Next<ChevronRight /></Button>
        <Button size="sm" className="ml-auto" onClick={() => api.place(card(), 'Quiz question')}>Put on board</Button>
      </div>
      <NoDevices what="Students answer aloud, on mini whiteboards or by show of hands." />
    </div>
  );
}

/* ---------------- Poll (show of hands) ---------------- */
export function PollBody({ api }: { api: BoardApi }) {
  const [question, setQuestion] = useState('Which method did you use?');
  const [opts, setOpts] = useState('Drawing\nTimes table\nCommon denominator');
  const labels = useMemo(() => opts.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 8), [opts]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const total = labels.reduce((s, l) => s + (counts[l] ?? 0), 0);
  const bump = (l: string, d: number) => setCounts((c) => ({ ...c, [l]: Math.max(0, (c[l] ?? 0) + d) }));
  return (
    <div className="grid gap-3 p-3">
      <input id="poll-q" aria-label="Poll question" className="input text-sm font-semibold" value={question} onChange={(e) => setQuestion(e.target.value)} />
      <textarea aria-label="Choices, one per line" className="input text-sm min-h-[70px]" value={opts} onChange={(e) => setOpts(e.target.value)} />
      <ul className="grid gap-2">
        {labels.map((l) => { const n = counts[l] ?? 0, pct = total ? Math.round((n / total) * 100) : 0; return (
          <li key={l} className="grid grid-cols-[1fr_auto] gap-2 items-center">
            <div className="grid gap-1"><div className="flex justify-between text-sm"><span className="font-semibold truncate">{l}</span><span className="tabular text-ink-3">{n} · {pct}%</span></div>
              <div className="h-2.5 rounded-full bg-surface-2 overflow-hidden"><div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} /></div></div>
            <span className="flex gap-1"><button type="button" className="icon-btn" aria-label={`One fewer vote for ${l}`} onClick={() => bump(l, -1)}><Minus /></button><button type="button" className="icon-btn bg-primary-soft text-primary" aria-label={`Add a vote for ${l}`} onClick={() => bump(l, 1)}><Plus /></button></span>
          </li>); })}
      </ul>
      <div className="flex gap-2"><Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={() => setCounts({})}>Reset</Button>
        <Button size="sm" className="ml-auto" disabled={!total} onClick={() => api.place(buildBarChart(labels, labels.map((l) => counts[l] ?? 0), lookFor(api.ink, api.surface), question), 'Poll results')}>Put results on board</Button></div>
      <NoDevices what="Count a show of hands and tap + for each vote." />
    </div>
  );
}

/* ---------------- Spin wheel ---------------- */
const WHEEL = ['#2563eb', '#dc2626', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#db2777'];
export function WheelBody({ api }: { api: BoardApi }) {
  const [src, setSrc] = useState('Aarav\nDiya\nKabir\nMeera\nRohan\nSara');
  const items = useMemo(() => src.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 40), [src]);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const n = Math.max(1, items.length), seg = 360 / n;
  const spin = () => {
    if (!items.length) return;
    const pick = Math.floor(Math.random() * items.length);
    // The pointer is at the top; segment k spans [k*seg, (k+1)*seg) clockwise from the top.
    const target = 360 - (pick * seg + seg / 2);
    const next = angle + 360 * 5 + ((target - (angle % 360)) + 360) % 360;
    setSpinning(true); setResult(null); setAngle(next);
    window.setTimeout(() => { setSpinning(false); setResult(items[pick]!); if (remove) setSrc(items.filter((_, k) => k !== pick).join('\n')); }, reduce ? 50 : 3300);
  };
  const r = 120;
  return (
    <div className="grid gap-3 p-3">
      <div className="relative mx-auto" style={{ width: 260, height: 260 }}>
        <svg viewBox="-130 -130 260 260" width="260" height="260" role="img" aria-label={`Wheel with ${items.length} entries`}
          style={{ transform: `rotate(${angle}deg)`, transition: reduce ? 'none' : 'transform 3.2s cubic-bezier(0.17, 0.67, 0.12, 1)' }}>
          {items.map((it, k) => {
            const a0 = ((k * seg - 90) * Math.PI) / 180, a1 = (((k + 1) * seg - 90) * Math.PI) / 180, mid = (a0 + a1) / 2;
            return (
              <g key={k}>
                <path d={n === 1 ? `M ${-r} 0 A ${r} ${r} 0 1 1 ${r} 0 A ${r} ${r} 0 1 1 ${-r} 0` : `M 0 0 L ${Math.cos(a0) * r} ${Math.sin(a0) * r} A ${r} ${r} 0 ${seg > 180 ? 1 : 0} 1 ${Math.cos(a1) * r} ${Math.sin(a1) * r} Z`} fill={WHEEL[k % WHEEL.length]} stroke="#fff" strokeWidth="2" />
                <text x={Math.cos(mid) * r * 0.62} y={Math.sin(mid) * r * 0.62} fill="#fff" fontSize={n > 16 ? 8 : 12} fontWeight="700" textAnchor="middle" dominantBaseline="middle"
                  transform={`rotate(${(mid * 180) / Math.PI}, ${Math.cos(mid) * r * 0.62}, ${Math.sin(mid) * r * 0.62})`}>{it.slice(0, 14)}</text>
              </g>
            );
          })}
          <circle r="16" fill="#fff" stroke="#0f172a" strokeWidth="3" />
        </svg>
        <svg viewBox="0 0 20 20" width="28" height="28" className="absolute left-1/2 -translate-x-1/2 -top-1" aria-hidden="true"><path d="M2 2 H18 L10 18 Z" fill="#0f172a" /></svg>
      </div>
      <p className="text-center text-2xl font-bold min-h-[2rem]" aria-live="polite">{spinning ? 'Spinning…' : result ?? ''}</p>
      <Button variant="primary" onClick={spin} disabled={spinning || !items.length}>Spin</Button>
      <textarea aria-label="Wheel entries, one per line" className="input text-sm min-h-[90px]" value={src} onChange={(e) => setSrc(e.target.value)} />
      <div className="flex items-center gap-2 text-sm">
        <label className="flex items-center gap-1.5"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={remove} onChange={(e) => setRemove(e.target.checked)} />Remove after each spin</label>
        <Button size="sm" className="ml-auto" disabled={!result} onClick={() => result && api.place([T(result, 0, 48, 48, api.ink, { bold: true })], 'Wheel result')}>Put on board</Button>
      </div>
      <p className="text-xs text-ink-3">Names are kept only in this window and are not saved.</p>
    </div>
  );
}

/* ---------------- Word guess ---------------- */
const MAX_MISSES = 7;
export function WordGuessBody({ api }: { api: BoardApi }) {
  const [secret, setSecret] = useState('');
  const [clue, setClue] = useState('');
  const [word, setWord] = useState<string | null>(null);
  const [guessed, setGuessed] = useState<string[]>([]);
  const letters = word ? [...word] : [];
  const misses = guessed.filter((g) => !word?.includes(g)).length;
  const won = !!word && letters.every((c) => !/[A-Z]/.test(c) || guessed.includes(c));
  const lost = misses >= MAX_MISSES;
  const shown = letters.map((c) => (!/[A-Z]/.test(c) ? c : guessed.includes(c) || lost ? c : '_')).join(' ');
  if (!word) return (
    <form className="grid gap-3 p-3" onSubmit={(e) => { e.preventDefault(); const w = secret.trim().toUpperCase(); if (/[A-Z]/.test(w)) { setWord(w); setGuessed([]); } }}>
      <p className="text-sm">Type a word or phrase without the class seeing it. It is hidden as you type.</p>
      <input id="wg-secret" type="password" autoComplete="off" aria-label="Secret word" className="input" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Secret word" />
      <input aria-label="Clue (optional)" className="input text-sm" value={clue} onChange={(e) => setClue(e.target.value)} placeholder="Clue (optional)" />
      <Button type="submit" variant="primary" disabled={!/[a-z]/i.test(secret)}>Start</Button>
    </form>
  );
  return (
    <div className="grid gap-3 p-3">
      {clue && <p className="text-sm text-ink-2">Clue: {clue}</p>}
      <p className="font-mono text-3xl font-bold text-center tracking-wider break-words" aria-live="polite" aria-label={`Word: ${shown.replace(/_/g, 'blank')}`}>{shown}</p>
      <div className="flex justify-center gap-1.5" aria-label={`${MAX_MISSES - misses} chances left`}>{Array.from({ length: MAX_MISSES }, (_, k) => <span key={k} className={cx('w-3 h-3 rounded-full', k < MAX_MISSES - misses ? 'bg-primary' : 'bg-line')} />)}</div>
      {won && <p className="text-center font-semibold text-success" role="status">Solved!</p>}
      {lost && <p className="text-center font-semibold text-danger" role="status">Out of chances. The answer is shown.</p>}
      <div className="grid grid-cols-9 gap-1">
        {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => (
          <button key={c} type="button" disabled={guessed.includes(c) || won || lost} onClick={() => setGuessed((g) => [...g, c])} aria-label={`Guess ${c}`}
            className={cx('h-9 rounded-md font-semibold text-sm', guessed.includes(c) ? (word.includes(c) ? 'bg-success-soft text-success' : 'bg-surface-2 text-ink-3 line-through') : 'bg-surface-2 hover:bg-surface-3')}>{c}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={() => { setWord(null); setSecret(''); setGuessed([]); }}>New word</Button>
        <Button size="sm" className="ml-auto" onClick={() => api.place([T(shown, 0, 48, 48, api.ink, { font: 'print' })], 'Word guess')}>Put on board</Button>
      </div>
    </div>
  );
}
