/**
 * Voice and typed commands: a deterministic parser from a phrase to an intent ("tool call"). It runs on the
 * device and never guesses beyond these patterns. The board executes an intent through the same launch
 * dispatcher the dock uses, so a command can do nothing a button cannot. The same intent list is the natural
 * tool surface for the AI assistant later (Agent 6), with every board change still undoable.
 */
import { FEATURES } from '../../features';
import type { Pattern } from '../canvas-engine/model';
import type { InkSlot, Surface } from '../canvas-engine/surfaces';

export type Intent =
  | { kind: 'record'; op: 'start' | 'stop' | 'pause' | 'resume' }
  | { kind: 'timer'; seconds: number }
  | { kind: 'page'; op: 'next' | 'prev' | 'new' | 'duplicate' | 'goto'; n?: number }
  | { kind: 'undo' } | { kind: 'redo' } | { kind: 'clear' }
  | { kind: 'tool'; tool: 'pen' | 'highlighter' | 'eraser' | 'laser' | 'select' | 'text' | 'note' | 'hand'; color?: InkSlot }
  | { kind: 'zoom'; op: 'in' | 'out' | 'fit' }
  | { kind: 'background'; surface?: Surface; pattern?: Pattern }
  | { kind: 'write'; text: string } | { kind: 'note'; text: string }
  | { kind: 'calc'; expr: string; spoken: string }
  | { kind: 'graph'; expr: string }
  | { kind: 'split' } | { kind: 'present'; on: boolean } | { kind: 'close-windows' }
  | { kind: 'search'; q: string }
  | { kind: 'dictate'; on: boolean } | { kind: 'captions'; on: boolean }
  | { kind: 'launch'; spec: string; label: string }
  | { kind: 'help' };

const COLORS: Record<string, InkSlot> = { black: 'default', white: 'default', default: 'default', red: 'red', blue: 'blue', green: 'green', orange: 'orange', purple: 'purple', violet: 'purple', yellow: 'yellow' };
const NUMS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, half: 0.5 };
const num = (s: string) => (NUMS[s] ?? Number(s));

/** Spoken maths to an expression math-engine understands. */
export function spokenMaths(s: string): string {
  let e = ` ${s.toLowerCase()} `;
  const rep: [RegExp, string][] = [
    [/square root of\s+(\S+)/g, 'sqrt($1)'], [/\bsquared\b/g, '^2'], [/\bcubed\b/g, '^3'], [/to the power of/g, '^'],
    [/(\d+(?:\.\d+)?)\s*(?:percent|%)\s+of/g, '$1/100*'], [/multiplied by|times|\bx\b(?=\s*\d)/g, '*'], [/divided by|\bover\b/g, '/'],
    [/\bplus\b|\badd\b/g, '+'], [/\bminus\b|take away/g, '-'], [/\bpoint\b/g, '.'], [/\bpi\b/g, 'pi'], [/[?]/g, ''],
  ];
  for (const [a, b] of rep) e = e.replace(a, b);
  for (const [w, n] of Object.entries(NUMS)) if (w.length > 2) e = e.replace(new RegExp(`\\b${w}\\b`, 'g'), String(n));
  return e.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, ' ').trim();
}

/** Removes the wake word and polite padding. Returns null if a wake word was required and missing. */
export function stripWake(text: string, requireWake: boolean): string | null {
  const t = text.trim().replace(/[.!]+$/, '');
  const m = /^(?:(?:ok|okay|hey|hi)\s+)?(?:board|chalk)\b[,\s]*(.*)$/i.exec(t);
  if (m) return m[1]!.trim();
  return requireWake ? null : t;
}

function findFeature(q: string): { spec: string; label: string } | null {
  const w = q.toLowerCase().replace(/^(the|a|an|my)\s+/, '').replace(/\s+(tool|window|app|widget)$/, '').trim();
  if (!w) return null;
  let best: { score: number; spec: string; label: string } | null = null;
  for (const f of FEATURES) {
    if (!f.launch || f.status === 'deferred') continue;
    const name = f.name.toLowerCase();
    const hay = `${name} ${f.keywords ?? ''} ${f.id.replace(/-/g, ' ')}`;
    let score = 0;
    if (name === w) score = 100;
    else if (name.startsWith(w) || w.startsWith(name)) score = 80;
    else if (name.includes(w)) score = 60;
    else if (w.split(' ').every((x) => x.length > 2 && hay.includes(x))) score = 40 + w.length / 10;
    if (score && (!best || score > best.score)) best = { score, spec: f.launch, label: f.name };
  }
  return best && { spec: best.spec, label: best.label };
}

export function parseCommand(raw: string): Intent | null {
  let t = raw.toLowerCase().trim().replace(/[.!]+$/, '').replace(/^(please|can you|could you|would you|i want to|let's|lets)\s+/, '').replace(/\s+please$/, '').trim();
  if (!t) return null;
  if (/^(help|what can (i|you) (say|do)|commands)$/.test(t)) return { kind: 'help' };

  // Screen recording first, so "start recording" never matches a feature name.
  if (/\b(record|recording)\b/.test(t) && !/\bdictat/.test(t)) {
    if (/\b(stop|end|finish)\b/.test(t)) return { kind: 'record', op: 'stop' };
    if (/\bpause\b/.test(t)) return { kind: 'record', op: 'pause' };
    if (/\b(resume|continue)\b/.test(t)) return { kind: 'record', op: 'resume' };
    if (/\b(start|begin|record|open)\b/.test(t)) return { kind: 'record', op: 'start' };
  }
  if (/\b(dictation|dictate|type what i say)\b/.test(t)) return { kind: 'dictate', on: !/\b(stop|end|off)\b/.test(t) };
  if (/\b(captions?|subtitles?)\b/.test(t)) return { kind: 'captions', on: !/\b(stop|hide|off|turn off)\b/.test(t) };

  const tm = /\b(?:set (?:a |the )?|start (?:a |the )?)?timer (?:for |of )?([\w.-]+)\s*(minutes?|mins?|seconds?|secs?)\b/.exec(t) ?? /\b([\w.-]+)\s*(minutes?|mins?|seconds?|secs?) timer\b/.exec(t);
  if (tm) { const n = num(tm[1]!); if (Number.isFinite(n) && n > 0) return { kind: 'timer', seconds: Math.round(/^s/.test(tm[2]!) ? n : n * 60) }; }

  if (/^(next|forward)( page| slide)?$|^go to the next (page|slide)$/.test(t)) return { kind: 'page', op: 'next' };
  if (/^(previous|back|last)( page| slide)?$|^go (back|to the previous (page|slide))$/.test(t)) return { kind: 'page', op: 'prev' };
  const gp = /^(?:go to |open |show )?(?:page|slide) (\w+)$/.exec(t); if (gp) { const n = num(gp[1]!); if (Number.isFinite(n)) return { kind: 'page', op: 'goto', n }; }
  if (/^(new|add a?|add|blank) (page|slide)$|^add (a )?(new )?page$/.test(t)) return { kind: 'page', op: 'new' };
  if (/^duplicate (this )?(page|slide)$/.test(t)) return { kind: 'page', op: 'duplicate' };
  if (/^undo( that)?$/.test(t)) return { kind: 'undo' };
  if (/^redo( that)?$/.test(t)) return { kind: 'redo' };
  if (/^(clear|erase|wipe) (the |this )?(page|board|slide)$/.test(t)) return { kind: 'clear' };
  if (/^zoom in$/.test(t)) return { kind: 'zoom', op: 'in' };
  if (/^zoom out$/.test(t)) return { kind: 'zoom', op: 'out' };
  if (/^(fit|zoom to fit|fit (the )?page|show everything)$/.test(t)) return { kind: 'zoom', op: 'fit' };
  if (/^(split( the)? screen|two boards|side by side|close split( screen)?)$/.test(t)) return { kind: 'split' };
  if (/^(teach( mode)?|present|start presenting|presentation mode|full ?screen)$/.test(t)) return { kind: 'present', on: true };
  if (/^(stop presenting|exit teach( mode)?|exit presentation)$/.test(t)) return { kind: 'present', on: false };
  if (/^close (all )?(the )?(windows|tools)$/.test(t)) return { kind: 'close-windows' };

  const bg = /\b(paper|graphite|chalkboard|blackboard|chalk board)\b/.exec(t);
  if (bg && /\b(background|page|board|surface|use|switch|change)\b/.test(t)) return { kind: 'background', surface: bg[1] === 'paper' ? 'paper' : bg[1] === 'graphite' ? 'graphite' : 'chalkboard' };
  const pt = /\b(grid|dots|dotted|lined|lines|plain|blank|music|staff)\b.*\b(background|paper|pattern|page)\b|\b(background|pattern)\b.*\b(grid|dots|lined|lines|plain|music|staff)\b/.exec(t);
  if (pt) { const w = (pt[1] ?? pt[4])!; return { kind: 'background', pattern: /grid/.test(w) ? 'grid' : /dot/.test(w) ? 'dots' : /line/.test(w) ? 'lines' : /music|staff/.test(w) ? 'music-staff' : 'none' }; }

  const tool = /^(?:use |select |pick |give me |switch to )?(?:the |a )?(?:(\w+) )?(pen|marker|highlighter|eraser|rubber|laser|laser pointer|pointer|select|selection|text|sticky note|note|hand|pan)(?: tool)?$/.exec(t);
  if (tool) {
    const c = tool[1] && COLORS[tool[1]];
    if (!tool[1] || c) {
      const k = tool[2]!; const tl = /pen|marker/.test(k) ? 'pen' : k === 'highlighter' ? 'highlighter' : /eraser|rubber/.test(k) ? 'eraser' : /laser|pointer/.test(k) ? 'laser' : /select/.test(k) ? 'select' : k === 'text' ? 'text' : /note/.test(k) ? 'note' : 'hand';
      return { kind: 'tool', tool: tl, color: c || undefined };
    }
  }
  const colourOnly = /^(?:colour|color|ink|pen colou?r)? ?(?:to )?(red|blue|green|orange|purple|yellow|black|white|default)(?: ink| colou?r)?$/.exec(t);
  if (colourOnly) return { kind: 'tool', tool: 'pen', color: COLORS[colourOnly[1]!] };

  const wr = /^(?:write|type)\s+(.+)$/i.exec(raw.trim()); if (wr) return { kind: 'write', text: wr[1]!.replace(/[.]$/, '') };
  const nt = /^(?:add (?:a )?(?:sticky )?note|note|sticky note)\s*(?:saying|that says|:)?\s+(.+)$/i.exec(raw.trim()); if (nt) return { kind: 'note', text: nt[1]! };

  const gr = /^(?:draw|plot|graph|show)(?: the)?(?: graph of)?\s+y\s*=\s*(.+)$/.exec(t); if (gr) return { kind: 'graph', expr: spokenMaths(gr[1]!) };
  const calc = /^(?:what is|what's|whats|calculate|work out|compute|how much is)\s+(.+)$/.exec(t);
  if (calc) return { kind: 'calc', expr: spokenMaths(calc[1]!), spoken: calc[1]! };

  const se = /^(?:search|google|look up|search for|search the web for)\s+(?:for\s+)?(.+)$/.exec(t); if (se) return { kind: 'search', q: se[1]! };

  const op = /^(?:open|show|start|launch|bring up|give me|insert|add|use)\s+(.+)$/.exec(t);
  const target = op ? op[1]! : t;
  const f = findFeature(target);
  if (f) return { kind: 'launch', spec: f.spec, label: f.label };
  return null;
}

export const COMMAND_EXAMPLES = [
  'Start screen recording', 'Stop recording', 'Set a timer for 5 minutes', 'Open the periodic table', 'Next page', 'Red pen',
  'Chalkboard background', 'Grid background', 'What is 12 times 8', 'Plot y = x squared', 'Write Homework: page 42', 'Add a note saying Quiz on Friday',
  'Mind map', 'Spin the wheel', 'Start captions', 'Start dictation', 'Undo', 'Zoom to fit',
];
