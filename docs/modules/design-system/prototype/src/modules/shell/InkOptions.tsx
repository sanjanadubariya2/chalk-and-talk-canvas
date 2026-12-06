/**
 * Ink, text and page-background controls for the board (prototype of what apps/web composes from
 * @cat/ui primitives over the engine's tool-options API).
 *
 * Rules shown here:
 *  - The palette is a set of slots. Each slot resolves to a shade tuned for the current page surface,
 *    and the resolved hex is what a new element stores. Existing elements never change colour.
 *  - The page background (surface + pattern) is per page, undoable, and never touches page content.
 */
import { AlertTriangle, AlignCenter, AlignLeft, AlignRight, Check, Circle, Paintbrush, Square } from 'lucide-react';
import { useId } from 'react';
import type { TextAlign } from '../canvas-engine/CanvasView';
import type { El, Page, Pattern } from '../canvas-engine/model';
import {
  contrast, INK_SLOTS, inkHex, MIN_INK, SURFACE_LIST, SURFACES, TEXT_FONTS, TEXT_SIZES,
  type InkChoice, type Surface, type TextFont,
} from '../canvas-engine/surfaces';
import { cx, IconButton, Popover, Tooltip } from '../ui';

type Side = 'top' | 'right' | 'bottom' | 'left';
export const SIZES = [{ name: 'Fine', v: 2.5 }, { name: 'Medium', v: 5 }, { name: 'Bold', v: 9 }, { name: 'Marker', v: 16 }];
export interface TextOptions { font: TextFont; size: number; align: TextAlign }

const cell = { width: 'calc(var(--tool) * 0.8)', height: 'calc(var(--tool) * 0.8)' } as const;
const sameChoice = (a: InkChoice, b: InkChoice) =>
  a.kind === b.kind && (a.kind === 'slot' ? a.slot === (b as typeof a).slot : a.hex === (b as typeof a).hex);

function Divider({ vertical }: { vertical: boolean }) {
  return <span className={cx('bg-line flex-none self-center', vertical ? 'h-px w-full' : 'w-px h-6')} aria-hidden="true" />;
}

/* ---------- Ink swatches ---------- */
export function InkSwatches({ surface, ink, onInk, vertical, tooltipSide }: {
  surface: Surface; ink: InkChoice; onInk: (c: InkChoice) => void; vertical: boolean; tooltipSide: Side;
}) {
  const s = SURFACES[surface];
  const customId = useId();
  const current = inkHex(ink, surface);
  const customLow = ink.kind === 'custom' && contrast(ink.hex, s.bg) < MIN_INK;
  return (
    <div role="radiogroup" aria-label={`Ink colour on ${s.label}`} className={cx('gap-1', vertical ? 'grid grid-cols-2' : 'flex flex-row')}>
      {INK_SLOTS.map((slot) => {
        const choice: InkChoice = { kind: 'slot', slot: slot.id };
        const hex = inkHex(choice, surface);
        const ratio = contrast(hex, s.bg);
        const name = slot.id === 'default' ? `Default ink (${s.inkName.toLowerCase()})` : slot.name;
        const on = sameChoice(ink, choice);
        return (
          <Tooltip key={slot.id} content={`${name} · ${ratio.toFixed(1)}:1 on ${s.label}`} side={tooltipSide}>
            <button type="button" role="radio" aria-checked={on} aria-label={name} onClick={() => onInk(choice)}
              className={cx('grid place-items-center rounded-md', on ? 'bg-primary-soft' : 'hover:bg-surface-2')} style={cell}>
              {/* The swatch sits on a chip of the page colour, so the teacher sees ink as it will look on the board. */}
              <span className="grid place-items-center rounded-full" style={{ width: 'calc(var(--tool) * 0.56)', height: 'calc(var(--tool) * 0.56)', background: s.bg, boxShadow: 'inset 0 0 0 1px var(--c-line-strong)' }}>
                <span className="block rounded-full" style={{ width: 'calc(var(--tool) * 0.34)', height: 'calc(var(--tool) * 0.34)', background: hex }} />
              </span>
            </button>
          </Tooltip>
        );
      })}
      <Tooltip content={customLow ? `Custom ${current}: hard to see on ${s.label}` : 'Custom colour'} side={tooltipSide}>
        <label htmlFor={customId} className={cx('relative grid place-items-center rounded-md cursor-pointer', ink.kind === 'custom' ? 'bg-primary-soft' : 'hover:bg-surface-2')} style={cell}>
          <span className="block rounded-full" aria-hidden="true"
            style={{ width: 'calc(var(--tool) * 0.42)', height: 'calc(var(--tool) * 0.42)', background: ink.kind === 'custom' ? ink.hex : 'conic-gradient(#d2463c, #e9b72e, #2e9e5b, #2f6fd6, #8256d0, #d2463c)' }} />
          {customLow && <AlertTriangle aria-hidden="true" className="absolute -right-0.5 -top-0.5 w-3.5 h-3.5 text-warning fill-[var(--c-surface)]" />}
          <input id={customId} type="color" className="sr-only" aria-label={customLow ? `Custom colour, hard to see on ${s.label}` : 'Custom colour'}
            value={ink.kind === 'custom' ? ink.hex : current}
            onChange={(e) => onInk({ kind: 'custom', hex: e.target.value })} />
        </label>
      </Tooltip>
    </div>
  );
}

/* ---------- Tool options tray ---------- */
export function OptionsTray(p: {
  tool: string; label: string; vertical: boolean; tooltipSide: Side; surface: Surface;
  ink: InkChoice; onInk: (c: InkChoice) => void;
  size: number; onSize: (v: number) => void;
  shape: 'rectangle' | 'ellipse'; onShape: (v: 'rectangle' | 'ellipse') => void;
  text: TextOptions; onText: (t: TextOptions) => void;
  /** True when the options edit a selected text element rather than the next one. */
  editingSelection: boolean;
}) {
  const isText = p.tool === 'text' || p.editingSelection;
  return (
    <div role="group" aria-label={p.editingSelection ? 'Selected text options' : `${p.label} options`}
      className={cx('tray flex gap-2 p-2 pointer-events-auto fade-in items-center overflow-auto scroll-thin',
        p.vertical ? 'flex-col max-h-[calc(100dvh-160px)]' : 'flex-row flex-wrap justify-center max-w-[calc(100vw-24px)]')}>
      {p.editingSelection && <span className="text-[11px] font-bold uppercase tracking-wide text-ink-3 px-1">Selected text</span>}
      {isText && <>
        <div role="radiogroup" aria-label="Text style" className={cx('flex gap-1', p.vertical ? 'flex-col w-full' : 'flex-row')}>
          {TEXT_FONTS.map((f) => (
            <Tooltip key={f.id} content={f.note} side={p.tooltipSide}>
              <button type="button" role="radio" aria-checked={p.text.font === f.id} onClick={() => p.onText({ ...p.text, font: f.id })}
                className={cx('rounded-md px-2 text-left', p.text.font === f.id ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2')}
                style={{ minHeight: cell.height }}>
                <span className="block leading-none" style={{ fontFamily: f.family, fontWeight: f.weight, fontSize: 'calc(var(--tool) * 0.42)' }}>Aa</span>
                <span className="block text-[11px] font-semibold text-ink-2">{f.label}</span>
              </button>
            </Tooltip>
          ))}
        </div>
        <Divider vertical={p.vertical} />
        <div role="radiogroup" aria-label="Text size" className={cx('gap-1', p.vertical ? 'grid grid-cols-2' : 'flex')}>
          {TEXT_SIZES.map((s, i) => (
            <Tooltip key={s.name} content={`${s.name} (${s.v} px)`} side={p.tooltipSide}>
              <button type="button" role="radio" aria-checked={p.text.size === s.v} aria-label={`${s.name} text`} onClick={() => p.onText({ ...p.text, size: s.v })}
                className={cx('grid place-items-center rounded-md font-semibold', p.text.size === s.v ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2')}
                style={{ ...cell, fontSize: 11 + i * 3 }}>A</button>
            </Tooltip>
          ))}
        </div>
        <Divider vertical={p.vertical} />
        <div role="radiogroup" aria-label="Alignment" className={cx('gap-1', p.vertical ? 'grid grid-cols-2' : 'flex')}>
          {([['left', 'Align left', <AlignLeft key="l" />], ['center', 'Centre', <AlignCenter key="c" />], ['right', 'Align right', <AlignRight key="r" />]] as const).map(([v, label, icon]) => (
            <Tooltip key={v} content={label} side={p.tooltipSide}>
              <button type="button" role="radio" aria-checked={p.text.align === v} aria-label={label} onClick={() => p.onText({ ...p.text, align: v })}
                className={cx('grid place-items-center rounded-md [&>svg]:w-[18px] [&>svg]:h-[18px]', p.text.align === v ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2')} style={cell}>{icon}</button>
            </Tooltip>
          ))}
        </div>
        <Divider vertical={p.vertical} />
      </>}
      <InkSwatches surface={p.surface} ink={p.ink} onInk={p.onInk} vertical={p.vertical} tooltipSide={p.tooltipSide} />
      {!isText && <>
        <Divider vertical={p.vertical} />
        <div role="radiogroup" aria-label="Stroke width" className={cx('gap-1', p.vertical ? 'grid grid-cols-2' : 'flex')}>
          {SIZES.map((s) => (
            <Tooltip key={s.name} content={s.name} side={p.tooltipSide}>
              <button type="button" role="radio" aria-checked={p.size === s.v} aria-label={`${s.name} width`} onClick={() => p.onSize(s.v)}
                className={cx('grid place-items-center rounded-md', p.size === s.v ? 'bg-primary-soft' : 'hover:bg-surface-2')} style={cell}>
                <span className="block rounded-full bg-ink" style={{ width: Math.min(22, s.v * 1.3 + 2), height: Math.min(22, s.v * 1.3 + 2) }} />
              </button>
            </Tooltip>
          ))}
        </div>
      </>}
      {p.tool === 'shape' && !p.editingSelection && <>
        <Divider vertical={p.vertical} />
        <div className={cx('gap-1', p.vertical ? 'grid grid-cols-2' : 'flex')}>
          <IconButton label="Rectangle" active={p.shape === 'rectangle'} aria-pressed={p.shape === 'rectangle'} tooltipSide={p.tooltipSide} onClick={() => p.onShape('rectangle')}><Square /></IconButton>
          <IconButton label="Ellipse" active={p.shape === 'ellipse'} aria-pressed={p.shape === 'ellipse'} tooltipSide={p.tooltipSide} onClick={() => p.onShape('ellipse')}><Circle /></IconButton>
        </div>
      </>}
    </div>
  );
}

/* ---------- Page background (surface + pattern) ---------- */
/** Colours an element draws with (ink, text, outlines). Custom elements draw their own chrome. */
function elementColors(el: El): string[] {
  switch (el.type) {
    case 'stroke': case 'text': return [el.color];
    case 'line': case 'shape': return [el.stroke];
    default: return [];
  }
}
/** How many items would be hard to see on a surface. Shown before switching; content is never recoloured. */
export function lowContrastCount(elements: El[], surface: Surface): number {
  const bg = SURFACES[surface].bg;
  return elements.filter((el) => elementColors(el).some((c) => c.startsWith('#') && contrast(c, bg) < MIN_INK)).length;
}
const PATTERNS: { id: Pattern; label: string }[] = [
  { id: 'none', label: 'Plain' }, { id: 'dots', label: 'Dots' }, { id: 'grid', label: 'Grid' }, { id: 'lines', label: 'Lines' }, { id: 'music-staff', label: 'Staff' },
];

function PatternChip({ pattern, surface }: { pattern: Pattern; surface: Surface }) {
  const s = SURFACES[surface];
  const c = s.pattern;
  const bg = {
    none: 'none',
    dots: `radial-gradient(${c} 1.4px, transparent 1.6px) 0 0 / 10px 10px`,
    grid: `linear-gradient(${c} 1px, transparent 1px) 0 0 / 10px 10px, linear-gradient(90deg, ${c} 1px, transparent 1px) 0 0 / 10px 10px`,
    lines: `linear-gradient(transparent 11px, ${c} 11px) 0 0 / 100% 12px`,
    'music-staff': `repeating-linear-gradient(transparent 0 4px, ${c} 4px 5px) 0 8px / 100% 25px no-repeat`,
  }[pattern];
  return <span aria-hidden="true" className="block h-10 rounded-sm border border-line" style={{ background: bg === 'none' ? s.bg : `${bg}, ${s.bg}` }} />;
}

export function PageBackgroundControl({ page, onChange, applyAll, onApplyAll, tooltipSide = 'bottom' }: {
  page: Page; onChange: (patch: Partial<Pick<Page, 'surface' | 'pattern'>>) => void;
  applyAll: boolean; onApplyAll: (v: boolean) => void; tooltipSide?: Side;
}) {
  const allId = useId();
  return (
    <Popover.Root>
      <Tooltip content="Page background" side={tooltipSide}>
        <Popover.Trigger asChild>
          <button type="button" className="icon-btn" aria-label={`Page background: ${SURFACES[page.surface].label}, ${PATTERNS.find((x) => x.id === page.pattern)?.label}`}>
            <span className="relative grid place-items-center">
              <Paintbrush />
              <span aria-hidden="true" className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full border border-line-strong" style={{ background: SURFACES[page.surface].bg }} />
            </span>
          </button>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Content side="bottom" align="end" className="w-[min(360px,calc(100vw-24px))] grid gap-4">
        <div className="grid gap-0.5">
          <span className="font-semibold">Page background</span>
          <span className="text-xs text-ink-3">Separate from the app’s light or dark mode. Your drawings keep their colours.</span>
        </div>
        <fieldset className="grid gap-2">
          <legend className="field-label mb-2">Surface</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Surface">
            {SURFACE_LIST.map((s) => {
              const low = lowContrastCount(page.elements, s.id);
              return (
                <button key={s.id} type="button" role="radio" aria-checked={page.surface === s.id} onClick={() => onChange({ surface: s.id })}
                  aria-description={low ? `${low} items on this page would be hard to see on ${s.label}` : undefined}
                  className={cx('card p-1.5 grid gap-1.5 text-left content-start', page.surface === s.id ? '!border-primary ring-2 ring-[var(--c-primary-soft)]' : 'card-interactive')}>
                  <span className="grid place-items-center h-12 rounded-sm text-lg font-semibold" style={{ background: s.bg, color: s.ink, fontFamily: 'var(--font-display)' }}>Aa</span>
                  <span className="grid px-0.5"><span className="text-sm font-semibold">{s.label}</span><span className="text-[11px] text-ink-3">{s.inkName} ink</span></span>
                  {low > 0 && page.surface !== s.id && (
                    <span className="badge badge-warning !whitespace-normal !leading-tight !py-0.5"><AlertTriangle aria-hidden="true" />{low} hard to see</span>
                  )}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="field-label mb-2">Pattern</legend>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Pattern">
            {PATTERNS.map((pt) => (
              <button key={pt.id} type="button" role="radio" aria-checked={page.pattern === pt.id} onClick={() => onChange({ pattern: pt.id })}
                className={cx('grid gap-1 rounded-md p-1 text-center', page.pattern === pt.id ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2')}>
                <PatternChip pattern={pt.id} surface={page.surface} />
                <span className="text-[11px] font-semibold">{pt.label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <label htmlFor={allId} className="flex items-center gap-2 text-sm">
          <input id={allId} type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={applyAll} onChange={(e) => onApplyAll(e.target.checked)} />
          Apply to every page in this board
        </label>
        <p className="text-xs text-ink-3 flex gap-1.5"><Check className="w-3.5 h-3.5 text-success flex-none mt-0.5" />Undo with Ctrl Z. Existing writing keeps its colours; new ink uses the shade tuned for the new surface.</p>
      </Popover.Content>
    </Popover.Root>
  );
}
