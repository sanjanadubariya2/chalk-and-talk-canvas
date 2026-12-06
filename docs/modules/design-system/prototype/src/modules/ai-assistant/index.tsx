/**
 * Prototype of @cat/ai-assistant: the Teaching Copilot side panel.
 * Replies here are SCRIPTED for the prototype and labelled as such in the UI. Production streams from the
 * backend over SSE (A6-T1 contract) and never shows canned answers; when AI is off it shows the
 * "not configured" state demonstrated below.
 */
import {
  AlertTriangle, ArrowUp, Check, Eye, EyeOff, FileText, Layers, ListChecks, Lightbulb, MousePointer2, NotebookPen, PlugZap, RefreshCw, Sparkles, Square, X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { uid, type El } from '../canvas-engine/model';
import { Button, cx, EmptyState, ProtoTag } from '../ui';

export type AiPanelState = 'ready' | 'not-configured' | 'error';
interface Msg { id: string; role: 'teacher' | 'copilot'; text: string; status?: 'streaming' | 'stopped' | 'done'; proposal?: Proposal }
interface Proposal { id: string; title: string; summary: string; elements: El[]; state: 'pending' | 'accepted' | 'rejected' }

const ACTIONS = [
  { id: 'explain', label: 'Explain a concept', icon: <Lightbulb />, prompt: 'Explain equivalent fractions for a Year 8 class, in three short steps.' },
  { id: 'example', label: 'Worked example on the board', icon: <NotebookPen />, prompt: 'Add a worked example: simplify 12/18.' },
  { id: 'practice', label: 'Practice questions', icon: <ListChecks />, prompt: 'Write four practice questions, easiest first.' },
  { id: 'summary', label: 'Summarise into notes', icon: <FileText />, prompt: 'Summarise this board into lesson notes.' },
];

const SCRIPT: Record<string, string> = {
  explain: 'Equivalent fractions name the same amount.\n\n1. Start with a picture: shade 3 of 4 slices, then cut every slice in half. Now 6 of 8 slices are shaded, and the shaded area has not changed.\n2. Connect it to numbers: multiplying the top and bottom by the same number makes the same cut. 3/4 = (3×2)/(4×2) = 6/8.\n3. Check understanding: ask why adding 2 to the top and bottom does not work (3/4 vs 5/6).',
  example: 'Here is a worked example laid out to the right of your drawing. Preview it on the board, then add it if it looks right.',
  practice: '1. 1/2 = ?/8\n2. 2/3 = 8/?\n3. Simplify 15/20\n4. Which is bigger, 5/6 or 7/9? Explain using equivalent fractions.',
  summary: 'Lesson notes: Equivalent fractions\n• Same amount, different cuts (pizza model, page 1)\n• Rule: multiply or divide top and bottom by the same number\n• Practice: missing numbers (page 2)\n• Exit ticket still empty: consider adding one question.',
};

function workedExample(): El[] {
  const x = 920, INK = 'var(--ink-default)';
  return [
    { id: uid('ai'), type: 'text', x, y: 150, text: 'Worked example', size: 34, color: '#2f6fd6', font: 'print' },
    { id: uid('ai'), type: 'text', x, y: 210, text: 'Simplify 12/18', size: 30, color: INK, font: 'print' },
    { id: uid('ai'), type: 'text', x, y: 268, text: '1. Common factor: 6', size: 26, color: INK, font: 'print' },
    { id: uid('ai'), type: 'text', x, y: 318, text: '2. 12 ÷ 6 = 2,  18 ÷ 6 = 3', size: 26, color: INK, font: 'print' },
    { id: uid('ai'), type: 'text', x, y: 368, text: '3. 12/18 = 2/3', size: 26, color: INK, font: 'print' },
    { id: uid('ai'), type: 'shape', shape: 'rectangle', x: x - 14, y: 336, w: 230, h: 46, stroke: '#2e9e5b', strokeWidth: 3 },
  ];
}

export function CopilotPanelBody({ state, context, onRetry, onPreview, onApply, suggestion }: {
  /** A contextual suggestion derived from the page and lesson (scripted in the prototype). */
  suggestion?: { text: string; action: 'explain' | 'example' | 'practice' | 'summary' };
  state: AiPanelState;
  context: { board: string; page: string; selection: number; lesson?: string };
  onRetry: () => void;
  onPreview: (els: El[] | null) => void;
  onApply: (els: El[]) => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [include, setInclude] = useState({ board: true, page: true, selection: true, lesson: true });
  const [previewing, setPreviewing] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const streaming = msgs.some((m) => m.status === 'streaming');

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [msgs]);
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); onPreview(null); }, []); // eslint-disable-line

  if (state === 'not-configured') return (
    <EmptyState tone="unavailable" icon={<PlugZap />} title="AI assistant is not configured on this server"
      body="Your administrator needs to connect an AI provider before the Copilot can be used. Nothing you write on your boards is sent anywhere." />
  );
  if (state === 'error') return (
    <EmptyState tone="unavailable" icon={<AlertTriangle />} title="The Copilot could not be reached"
      body="The server did not respond. Your board is safe and saved separately. Try again in a moment."
      action={<Button icon={<RefreshCw />} onClick={onRetry}>Try again</Button>} />
  );

  const send = (actionId: string, prompt: string) => {
    if (streaming) return;
    const full = SCRIPT[actionId] ?? 'This prototype only scripts the four suggested actions. The real Copilot answers free-form questions.';
    const reply: Msg = { id: uid('m'), role: 'copilot', text: '', status: 'streaming' };
    setMsgs((m) => [...m, { id: uid('m'), role: 'teacher', text: prompt }, reply]);
    let i = 0;
    timer.current = window.setInterval(() => {
      i = Math.min(full.length, i + 4);
      setMsgs((m) => m.map((x) => (x.id === reply.id ? { ...x, text: full.slice(0, i) } : x)));
      if (i >= full.length) {
        window.clearInterval(timer.current!); timer.current = null;
        setMsgs((m) => m.map((x) => (x.id === reply.id ? { ...x, status: 'done', proposal: actionId === 'example'
          ? { id: uid('pr'), title: 'Worked example: simplify 12/18', summary: `Adds 6 items to “${context.page}”`, elements: workedExample(), state: 'pending' } : undefined } : x)));
      }
    }, 24);
    setDraft('');
  };
  const stop = () => {
    if (timer.current) window.clearInterval(timer.current); timer.current = null;
    setMsgs((m) => m.map((x) => (x.status === 'streaming' ? { ...x, status: 'stopped' } : x)));
  };
  const setProposal = (mid: string, st: Proposal['state']) => setMsgs((m) => m.map((x) => (x.id === mid && x.proposal ? { ...x, proposal: { ...x.proposal, state: st } } : x)));

  const chips: { key: keyof typeof include; label: string; icon: JSX.Element; show: boolean }[] = [
    { key: 'board', label: context.board, icon: <Layers />, show: true },
    { key: 'page', label: context.page, icon: <FileText />, show: true },
    { key: 'selection', label: `${context.selection} selected`, icon: <MousePointer2 />, show: context.selection > 0 },
    { key: 'lesson', label: context.lesson ?? '', icon: <NotebookPen />, show: !!context.lesson },
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <div ref={scroller} className="flex-1 min-h-0 overflow-auto scroll-thin p-4 grid content-start gap-4" aria-live="polite" aria-busy={streaming}>
        <div className="rounded-md border border-dashed border-line-strong p-3 text-xs text-ink-2 flex gap-2 items-start">
          <ProtoTag>Scripted</ProtoTag>
          <span>Replies in this prototype are pre-written to show the interaction. They are not AI output.</span>
        </div>
        {msgs.length === 0 && (
          <div className="grid gap-3">
            {suggestion && (
              <div className="rounded-lg border-2 border-chalk bg-chalk-soft p-3 grid gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-ink-2 flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5" />Suggested for this page</span>
                <p className="text-sm">{suggestion.text}</p>
                <button type="button" className="btn btn-primary btn-sm justify-self-start"
                  onClick={() => { const a = ACTIONS.find((x) => x.id === suggestion.action)!; send(a.id, a.prompt); }}>
                  {ACTIONS.find((x) => x.id === suggestion.action)!.label}
                </button>
              </div>
            )}
            <p className="text-sm text-ink-2">Ask for an explanation, an example or questions. Anything that changes your board arrives as a proposal you can preview first.</p>
            <div className="grid gap-2">
              {ACTIONS.map((a) => (
                <button key={a.id} type="button" onClick={() => send(a.id, a.prompt)}
                  className="card card-interactive text-left p-3 flex gap-3 items-center min-h-target">
                  <span className="w-9 h-9 rounded-md grid place-items-center bg-chalk-soft text-ink flex-none [&>svg]:w-[18px] [&>svg]:h-[18px]">{a.icon}</span>
                  <span className="text-sm font-semibold">{a.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={cx('grid gap-2', m.role === 'teacher' && 'justify-items-end')}>
            {m.role === 'teacher'
              ? <div className="max-w-[85%] rounded-lg rounded-br-xs bg-primary text-primary-on px-3 py-2 text-sm">{m.text}</div>
              : (
                <div className="grid gap-2 w-full">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-3"><Sparkles className="w-3.5 h-3.5 text-chalk" />Copilot
                    {m.status === 'streaming' && <span className="badge badge-chalk">Writing…</span>}
                    {m.status === 'stopped' && <span className="badge badge-warning">Stopped</span>}</div>
                  {/* Rendered as plain text: model output is untrusted and never injected as HTML. */}
                  <div className="text-sm whitespace-pre-wrap leading-relaxed" style={{ maxWidth: '62ch' }}>{m.text}{m.status === 'streaming' && <span className="inline-block w-2 h-4 bg-ink-3 align-middle ml-0.5 animate-pulse" />}</div>
                  {m.proposal && (
                    <div className={cx('rounded-lg border-2 p-3 grid gap-3', m.proposal.state === 'pending' ? 'border-chalk bg-chalk-soft' : 'border-line bg-surface-2')}>
                      <div className="flex items-start gap-2">
                        <Sparkles className="w-4 h-4 mt-0.5 text-ink" />
                        <div className="flex-1 min-w-0"><div className="font-semibold text-sm">{m.proposal.title}</div><div className="text-xs text-ink-2">{m.proposal.summary}</div></div>
                        {m.proposal.state === 'accepted' && <span className="badge badge-success"><Check />Added</span>}
                        {m.proposal.state === 'rejected' && <span className="badge">Dismissed</span>}
                      </div>
                      {m.proposal.state === 'pending' && (
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" icon={previewing === m.id ? <EyeOff /> : <Eye />} aria-pressed={previewing === m.id}
                            onClick={() => { const on = previewing !== m.id; setPreviewing(on ? m.id : null); onPreview(on ? m.proposal!.elements : null); }}>
                            {previewing === m.id ? 'Hide preview' : 'Preview on board'}
                          </Button>
                          <Button size="sm" variant="primary" icon={<Check />} onClick={() => { onApply(m.proposal!.elements); onPreview(null); setPreviewing(null); setProposal(m.id, 'accepted'); }}>Add to board</Button>
                          <Button size="sm" variant="ghost" icon={<X />} onClick={() => { onPreview(null); setPreviewing(null); setProposal(m.id, 'rejected'); }}>Dismiss</Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
          </div>
        ))}
      </div>
      <form className="flex-none border-t border-line p-3 grid gap-2 bg-surface" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) send('free', draft.trim()); }}>
        <div className="flex flex-wrap gap-1.5" aria-label="Context sent with your message">
          {chips.filter((c) => c.show).map((c) => (
            <button key={c.key} type="button" aria-pressed={include[c.key]} onClick={() => setInclude((s) => ({ ...s, [c.key]: !s[c.key] }))}
              className={cx('badge border max-w-[180px] cursor-pointer', include[c.key] ? 'badge-primary border-transparent' : 'bg-transparent border-dashed border-line-strong line-through')}
              title={include[c.key] ? 'Included. Select to leave it out.' : 'Left out. Select to include.'}>
              {c.icon}<span className="truncate">{c.label}</span>
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <label htmlFor="copilot-input" className="sr-only">Message the Copilot</label>
          <textarea id="copilot-input" rows={2} className="input flex-1 !min-h-0" placeholder="Ask about this lesson…" value={draft}
            onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (draft.trim()) send('free', draft.trim()); } }} />
          {streaming
            ? <Button variant="secondary" icon={<Square />} onClick={stop} aria-label="Stop generating">Stop</Button>
            : <button type="submit" className="btn btn-primary !px-0 w-target" aria-label="Send" disabled={!draft.trim()}><ArrowUp /></button>}
        </div>
        <p className="text-[11px] text-ink-3">Only the highlighted context is sent. Do not include student names.</p>
      </form>
    </div>
  );
}
