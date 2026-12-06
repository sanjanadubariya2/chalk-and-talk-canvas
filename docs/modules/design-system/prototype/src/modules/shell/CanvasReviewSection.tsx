/**
 * Design review: appearance vs canvas, ink visibility on every surface, board text styles and handwriting.
 * Every number is computed from surfaces.ts, the same data the board uses.
 */
import { Check, PenLine, X } from 'lucide-react';
import {
  contrast, INK_SLOTS, inkHex, MIN_INK, MIN_TEXT, SURFACE_LIST, TEXT_FONTS, type Surface,
} from '../canvas-engine/surfaces';
import { cx } from '../ui';

/** App chrome colours for the two appearances (from tokens.css), for the miniature previews. */
const APPEARANCE = {
  Light: { chrome: '#ffffff', ground: '#f3f5f3', line: '#d3dad6', text: '#17201e' },
  Dark: { chrome: '#182120', ground: '#101614', line: '#2c3836', text: '#e6ecea' },
} as const;

function Mini({ appearance, surface }: { appearance: keyof typeof APPEARANCE; surface: Surface }) {
  const a = APPEARANCE[appearance];
  const s = SURFACE_LIST.find((x) => x.id === surface)!;
  return (
    <svg viewBox="0 0 200 124" className="w-full rounded-md border border-line" role="img"
      aria-label={`${appearance} app with a ${s.label} page: the page keeps its own colours`}>
      <rect width="200" height="124" fill={a.ground} />
      <rect width="200" height="16" fill={a.chrome} /><line x1="0" x2="200" y1="16" y2="16" stroke={a.line} />
      <rect x="8" y="5" width="40" height="6" rx="2" fill={a.text} opacity="0.7" />
      <rect x="4" y="22" width="14" height="70" rx="4" fill={a.chrome} stroke={a.line} />
      <rect x="24" y="22" width="170" height="96" rx="4" fill={s.bg} />
      <text x="36" y="48" fontSize="13" fill={s.ink} style={{ fontFamily: "'Playwrite GB J', cursive" }}>Hello, class</text>
      <path d="M36 72 q18 -18 36 0 t36 0" stroke={s.ink} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M120 64 h50" stroke={inkHex({ kind: 'slot', slot: 'red' }, s.id)} strokeWidth="3" strokeLinecap="round" />
      <path d="M120 78 h50" stroke={inkHex({ kind: 'slot', slot: 'blue' }, s.id)} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function CanvasReviewSection() {
  return (
    <div className="grid gap-5">
      <div className="card p-4 grid gap-3">
        <h3 className="text-md font-ui font-semibold">App appearance and page background are independent</h3>
        <p className="text-sm text-ink-2" style={{ maxWidth: '72ch' }}>
          Light, Dark or Auto changes the app around the board. Each page keeps its own surface (Paper, Graphite or Chalkboard)
          and pattern (Plain, Dots, Grid, Lines or Staff), so a dark app still shows a white Paper page. Both can change at any
          time. Changing the page background never edits content: existing ink keeps its colour, and only new ink picks the
          shade tuned for the new surface.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {(['Light', 'Dark'] as const).flatMap((a) => SURFACE_LIST.map((s) => (
            <figure key={a + s.id} className="grid gap-1 m-0">
              <Mini appearance={a} surface={s.id} />
              <figcaption className="text-xs text-ink-3">{a} app · {s.label} page</figcaption>
            </figure>
          )))}
        </div>
      </div>

      <div className="card p-4 grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-md font-ui font-semibold flex-1">Ink visibility on every surface</h3>
          <span className="text-xs text-ink-3">Strokes need {MIN_INK}:1 (WCAG 1.4.11, graphics) · board text aims for {MIN_TEXT}:1</span>
        </div>
        <p className="text-sm text-ink-2" style={{ maxWidth: '72ch' }}>
          A colour slot (for example Red) has a shade for light pages and one for dark pages. The board stores the resolved hex,
          so changing the background later never recolours existing ink. A custom colour that is hard to see shows a warning in the palette.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular min-w-[560px]">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="py-1.5 font-semibold">Slot</th>
                {SURFACE_LIST.map((s) => <th key={s.id} className="font-semibold">{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {INK_SLOTS.map((slot) => (
                <tr key={slot.id} className="border-t border-line">
                  <td className="py-2 pr-3 font-semibold">{slot.id === 'default' ? 'Default ink' : slot.name}</td>
                  {SURFACE_LIST.map((s) => {
                    const hex = inkHex({ kind: 'slot', slot: slot.id }, s.id);
                    const r = contrast(hex, s.bg);
                    const ok = r >= MIN_INK;
                    return (
                      <td key={s.id} className="py-2 pr-3">
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-grid place-items-center w-9 h-6 rounded-sm border border-line" style={{ background: s.bg }}>
                            <span className="block w-6 h-1.5 rounded-full" style={{ background: hex }} />
                          </span>
                          <span className={cx('font-mono text-xs', ok ? 'text-success' : 'text-danger font-bold')}>
                            {r.toFixed(1)}:1 {ok ? '✓' : '✗'}
                          </span>
                          {ok && r < MIN_TEXT && <span className="badge badge-warning">ink only</span>}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-4 grid gap-3 content-start">
          <h3 className="text-md font-ui font-semibold">Typed text styles</h3>
          <p className="text-sm text-ink-2">Regular is the default. Print and Cursive are opt-in per text box. Size, colour and alignment apply to every style. The handwriting fonts ship with the app, so they work offline.</p>
          <ul className="grid gap-2">
            {TEXT_FONTS.map((f) => (
              <li key={f.id} className="rounded-md border border-line p-3 grid gap-1">
                <span className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold">{f.label}</span><span className="text-[11px] text-ink-3">schema: {f.schema}</span></span>
                <span style={{ fontFamily: f.family, fontWeight: f.weight, fontSize: 26, lineHeight: 1.3 }}>Equivalent fractions</span>
                <span className="text-xs text-ink-3">{f.note}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-4 grid gap-3 content-start">
          <h3 className="text-md font-ui font-semibold flex items-center gap-2"><PenLine className="w-4 h-4" />Freehand handwriting</h3>
          <ul className="grid gap-2 text-sm">
            {[
              [true, 'Write with a stylus, a finger or a mouse using Pen (P) or Highlighter (M).'],
              [true, 'Stylus pressure sets the stroke width where the hardware reports it. Finger and mouse strokes keep an even width instead of a fake taper.'],
              [true, 'Each stroke is a separate element: select (V), move, erase (E), undo and redo.'],
              [true, '“Draw with stylus only” lets fingers pan and pinch while the pen writes (palm rejection).'],
              [true, 'Handwriting and typed text are separate tools; neither turns into the other.'],
              [false, 'No handwriting recognition or conversion to text. That is a possible future feature.'],
            ].map(([yes, t]) => (
              <li key={t as string} className="flex gap-2">
                {yes ? <Check className="w-4 h-4 text-success flex-none mt-0.5" /> : <X className="w-4 h-4 text-ink-3 flex-none mt-0.5" />}
                <span className={cx(!yes && 'text-ink-2')}>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
