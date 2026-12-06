/** A small live preview of board elements, drawn with the board's own element renderer. */
import { bounds, type El } from '../canvas-engine/model';
import { ElementView } from '../canvas-engine/render';
import { SURFACES, surfaceStyle, type Surface } from '../canvas-engine/surfaces';

export function ElementsPreview({ els, surface, height = 200, label }: { els: El[]; surface: Surface; height?: number; label: string }) {
  if (!els.length) return <div className="rounded-md border border-dashed border-line-strong grid place-items-center text-xs text-ink-3" style={{ height }}>Nothing to preview yet</div>;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of els) { const b = bounds(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  const pad = 24;
  return (
    <svg role="img" aria-label={label} viewBox={`${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}`} className="w-full rounded-md border border-line"
      style={{ ...surfaceStyle(surface), height, background: SURFACES[surface].bg }} preserveAspectRatio="xMidYMid meet">
      {els.map((e) => <ElementView key={e.id} el={e} />)}
    </svg>
  );
}
