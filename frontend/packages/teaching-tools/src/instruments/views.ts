import { DEFAULT_TOOL_STYLE } from '@cat/canvas-engine';
import type { Vec2 } from '@cat/contracts';
import { arcPoints } from '../geometry/compass';
import { protractorPointAt, protractorReading, protractorTicks } from '../geometry/protractor';
import { CSS_PX_PER_CM, formatLength, rulerTicks } from '../geometry/ruler';
import { setSquareSecondLeg } from '../geometry/set-square';
import { add, angleOf, distance, rotateAbout, scale, sub } from '../transitional/vec2';
import { insertLine, insertPenStroke } from './elements';
import { frameAt, grab, spokenDegrees, svg, svgText, type InstrumentView } from './overlay-kit';

const CM = CSS_PX_PER_CM;
const INK = '#1E1E1E';
const BODY = 'rgba(255, 251, 230, 0.85)';
const ACCENT = '#1D4ED8';
const length = (worldUnits: number) => formatLength(worldUnits / CM, 'cm');
const turn = (v: Vec2, angle: number) => rotateAbout(v, { x: 0, y: 0 }, angle);

function rotateHandle(doc: Document, root: SVGSVGElement, at: Vec2): void {
  const handle = grab(
    svg(doc, 'circle', { cx: at.x, cy: at.y, r: 11, fill: ACCENT, 'fill-opacity': 0.9 }),
    'rotate',
  );
  root.append(handle, svgText(doc, '↻', textAttrs(at, 14, '#FFFFFF')));
}

const textAttrs = (at: Vec2, size: number, fill = INK) => ({
  x: at.x,
  y: at.y,
  'font-size': size,
  'font-family': 'system-ui, sans-serif',
  'text-anchor': 'middle',
  'dominant-baseline': 'central',
  fill,
  'aria-hidden': 'true',
});

// ---------------------------------------------------------------------------------------------
// Ruler: the measuring edge is the top of the body; 0 is at the left.
// ---------------------------------------------------------------------------------------------

const RULER_PAD = CM;
const RULER_WIDTH = 2.5 * CM;

export const rulerView: InstrumentView<'ruler'> = {
  key: 'ruler',
  toolId: 'teaching-tools/ruler',
  roleDescription: 'ruler',
  hideLabel: 'Hide ruler',
  frame: (p) =>
    frameAt(
      p.origin,
      p.angle,
      { width: p.length + 2 * RULER_PAD, height: RULER_WIDTH },
      { x: RULER_PAD, y: 0 },
    ),
  shapeKey: (p) => String(p.length),
  build(doc, root, p) {
    const w = p.length + 2 * RULER_PAD;
    root.append(
      grab(
        svg(doc, 'rect', { width: w, height: RULER_WIDTH, rx: 4, fill: BODY, stroke: INK }),
        'body',
      ),
    );
    for (const tick of rulerTicks({ unit: 'cm', length: p.length })) {
      const x = RULER_PAD + tick.distance;
      const h = RULER_WIDTH * (tick.level === 'major' ? 0.35 : tick.level === 'mid' ? 0.25 : 0.15);
      root.append(svg(doc, 'line', { x1: x, y1: 0, x2: x, y2: h, stroke: INK, 'stroke-width': 1 }));
      if (tick.label !== undefined) {
        root.append(svgText(doc, tick.label, textAttrs({ x, y: RULER_WIDTH * 0.55 }, 12)));
      }
    }
    root.append(svgText(doc, 'cm', textAttrs({ x: RULER_PAD / 2, y: RULER_WIDTH * 0.55 }, 10)));
    rotateHandle(doc, root, { x: w - RULER_PAD / 2, y: RULER_WIDTH * 0.7 });
  },
  label: (p) => `Ruler, ${length(p.length)} long, rotated ${spokenDegrees(p.angle)} degrees`,
  rigid: (p) => ({ position: p.origin, rotation: p.angle }),
  withRigid: (p, r) => ({ ...p, origin: r.position, angle: r.rotation }),
  pivot: (p) => add(p.origin, turn({ x: p.length / 2, y: 0 }, p.angle)),
  placedAt: (p, centre) => ({
    ...p,
    origin: sub(centre, turn({ x: p.length / 2, y: 0 }, p.angle)),
  }),
};

// ---------------------------------------------------------------------------------------------
// Protractor (180°): the baseline runs through the centre; readings increase counter-clockwise.
// ---------------------------------------------------------------------------------------------

const PROT_PAD = 0.6 * CM;

/** Whole degrees on the 180° scale, from a pointer. */
export function armReading(
  p: { center: Vec2; angle: number; radius: number; kind: 180 | 360 },
  at: Vec2,
): number | null {
  const r = protractorReading(p, at);
  if (!r) return null;
  if (!r.onScale) return r.outer > 270 ? 0 : 180;
  return Math.round(r.outer);
}

export const protractorView: InstrumentView<'protractor'> = {
  key: 'protractor',
  toolId: 'teaching-tools/protractor',
  roleDescription: 'protractor',
  hideLabel: 'Hide protractor',
  frame: (p) =>
    frameAt(
      p.center,
      p.angle,
      { width: 2 * p.radius + 2 * PROT_PAD, height: p.radius + 2.5 * PROT_PAD },
      { x: p.radius + PROT_PAD, y: p.radius + PROT_PAD },
    ),
  shapeKey: (p) => `${p.radius}|${p.arm}`,
  build(doc, root, p) {
    const r = p.radius;
    const c = { x: r + PROT_PAD, y: r + PROT_PAD };
    root.append(
      grab(
        svg(doc, 'path', {
          d: `M ${c.x - r} ${c.y} A ${r} ${r} 0 0 1 ${c.x + r} ${c.y} Z`,
          fill: BODY,
          stroke: INK,
        }),
        'body',
      ),
    );
    for (const t of protractorTicks(180)) {
      const len = t.level === 'major' ? 14 : t.level === 'mid' ? 9 : 5;
      const outer = add(c, scale(t.direction, r));
      const inner = add(c, scale(t.direction, r - len));
      root.append(
        svg(doc, 'line', { x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y, stroke: INK }),
      );
      if (t.outerLabel !== undefined && t.innerLabel !== undefined) {
        root.append(
          svgText(doc, t.outerLabel, textAttrs(add(c, scale(t.direction, r - 24)), 10)),
          svgText(doc, t.innerLabel, textAttrs(add(c, scale(t.direction, r - 40)), 8, '#555555')),
        );
      }
    }
    root.append(
      svg(doc, 'line', { x1: c.x - 6, y1: c.y, x2: c.x + 6, y2: c.y, stroke: INK }),
      svg(doc, 'line', { x1: c.x, y1: c.y - 6, x2: c.x, y2: c.y, stroke: INK }),
    );
    const rad = (p.arm * Math.PI) / 180;
    const dir = { x: Math.cos(rad), y: -Math.sin(rad) };
    const tip = add(c, scale(dir, r + 14));
    root.append(
      svg(doc, 'line', {
        x1: c.x,
        y1: c.y,
        x2: tip.x,
        y2: tip.y,
        stroke: ACCENT,
        'stroke-width': 2,
      }),
      grab(svg(doc, 'circle', { cx: tip.x, cy: tip.y, r: 10, fill: ACCENT }), 'arm'),
      svgText(doc, `${p.arm}°`, textAttrs(add(c, scale(dir, r * 0.55)), 13, ACCENT)),
    );
    rotateHandle(doc, root, { x: c.x + r, y: c.y + PROT_PAD });
  },
  label: (p) =>
    `Protractor reading ${p.arm} degrees, inner scale ${180 - p.arm}, rotated ${spokenDegrees(p.angle)} degrees`,
  rigid: (p) => ({ position: p.center, rotation: p.angle }),
  withRigid: (p, r) => ({ ...p, center: r.position, angle: r.rotation }),
  pivot: (p) => p.center,
  placedAt: (p, centre) => ({ ...p, center: centre }),
  dragPart(part, start, _from, to) {
    if (part !== 'arm') return null;
    const arm = armReading(start, to);
    return arm === null ? null : { ...start, arm };
  },
  onKey(key, shift, p, actions) {
    if (key === ',' || key === '<' || key === '.' || key === '>') {
      const step = (shift ? 10 : 1) * (key === ',' || key === '<' ? -1 : 1);
      return { ...p, arm: Math.min(180, Math.max(0, p.arm + step)) };
    }
    if (key === 'Enter') {
      const pageId = actions.host.pageId();
      insertLine(
        actions.host.engine,
        pageId,
        p.center,
        protractorPointAt(p, p.arm),
        DEFAULT_TOOL_STYLE.line.stroke,
        'Mark angle',
      );
      actions.announce(`Drew a line at ${p.arm} degrees`);
      return 'handled';
    }
    return null;
  },
};

// ---------------------------------------------------------------------------------------------
// Set square: the right angle at the top left, the first leg along the top.
// ---------------------------------------------------------------------------------------------

const SQ_PAD = 0.6 * CM;

export const setSquareView: InstrumentView<'setSquare'> = {
  key: 'setSquare',
  toolId: 'teaching-tools/set-square',
  roleDescription: 'set square',
  hideLabel: 'Hide set square',
  frame: (p) =>
    frameAt(
      p.origin,
      p.angle,
      { width: p.size + 2 * SQ_PAD, height: setSquareSecondLeg(p) + 2 * SQ_PAD },
      { x: SQ_PAD, y: SQ_PAD },
    ),
  shapeKey: (p) => `${p.size}|${p.kind}`,
  build(doc, root, p) {
    const a = p.size;
    const b = setSquareSecondLeg(p);
    const o = SQ_PAD;
    root.append(
      grab(
        svg(doc, 'polygon', {
          points: `${o},${o} ${o + a},${o} ${o},${o + b}`,
          fill: BODY,
          stroke: INK,
        }),
        'body',
      ),
    );
    for (const tick of rulerTicks({ unit: 'cm', length: a })) {
      const x = o + tick.distance;
      const h = tick.level === 'major' ? 12 : tick.level === 'mid' ? 8 : 4;
      root.append(svg(doc, 'line', { x1: x, y1: o, x2: x, y2: o + h, stroke: INK }));
      if (tick.label !== undefined && tick.distance > 0 && tick.distance < a - CM / 2) {
        root.append(svgText(doc, tick.label, textAttrs({ x, y: o + 20 }, 10)));
      }
    }
    const corner = { x: o + Math.min(a, b) * 0.28, y: o + Math.min(a, b) * 0.28 };
    const switcher = grab(
      svg(doc, 'rect', {
        x: corner.x - 22,
        y: corner.y - 10,
        width: 44,
        height: 20,
        rx: 4,
        fill: '#FFFFFF',
        stroke: ACCENT,
      }),
      'kind',
    );
    root.append(switcher, svgText(doc, p.kind === '45' ? '45°' : '30°', textAttrs(corner, 11)));
    rotateHandle(doc, root, { x: o + a * 0.55, y: o + b * 0.2 });
  },
  label: (p) =>
    `Set square, ${p.kind === '45' ? '45 degree' : '30 and 60 degree'}, rotated ${spokenDegrees(p.angle)} degrees. Press K to switch shape.`,
  rigid: (p) => ({ position: p.origin, rotation: p.angle }),
  withRigid: (p, r) => ({ ...p, origin: r.position, angle: r.rotation }),
  pivot: (p) => add(p.origin, turn({ x: p.size / 3, y: setSquareSecondLeg(p) / 3 }, p.angle)),
  placedAt: (p, centre) => ({
    ...p,
    origin: sub(centre, turn({ x: p.size / 3, y: setSquareSecondLeg(p) / 3 }, p.angle)),
  }),
  tap: (part, p) => (part === 'kind' ? { ...p, kind: p.kind === '45' ? '30-60' : '45' } : null),
  onKey: (key, _shift, p) =>
    key === 'k' || key === 'K' ? { ...p, kind: p.kind === '45' ? '30-60' : '45' } : null,
};

// ---------------------------------------------------------------------------------------------
// Compass: needle and pencil; the layer turns with the pencil's direction.
// ---------------------------------------------------------------------------------------------

const COMPASS_PAD = 0.8 * CM;
export const COMPASS_LIMITS = { minRadius: 0.2 * CM, maxRadius: 40 * CM } as const;
const clampRadius = (r: number) =>
  Math.min(COMPASS_LIMITS.maxRadius, Math.max(COMPASS_LIMITS.minRadius, r));

/** The compass view. Its keyboard sweep (Space to start and finish) keeps state per mount. */
export function compassView(): InstrumentView<'compass'> {
  let sweepFrom: number | null = null;
  return {
    key: 'compass',
    toolId: 'teaching-tools/compass',
    roleDescription: 'compass',
    hideLabel: 'Hide compass',
    frame: (p) =>
      frameAt(
        p.pivot,
        p.startAngle,
        { width: p.radius + 2 * COMPASS_PAD, height: 2 * COMPASS_PAD },
        { x: COMPASS_PAD, y: COMPASS_PAD },
      ),
    shapeKey: (p) => String(p.radius),
    build(doc, root, p) {
      const needle = { x: COMPASS_PAD, y: COMPASS_PAD };
      const pencil = { x: COMPASS_PAD + p.radius, y: COMPASS_PAD };
      root.append(
        svg(doc, 'circle', {
          cx: needle.x,
          cy: needle.y,
          r: p.radius,
          fill: 'none',
          stroke: ACCENT,
          'stroke-opacity': 0.35,
          'stroke-dasharray': '6 6',
        }),
        svg(doc, 'line', {
          x1: needle.x,
          y1: needle.y,
          x2: pencil.x,
          y2: pencil.y,
          stroke: INK,
          'stroke-width': 4,
          'stroke-linecap': 'round',
        }),
        grab(svg(doc, 'circle', { cx: needle.x, cy: needle.y, r: 12, fill: INK }), 'body'),
        grab(svg(doc, 'circle', { cx: pencil.x, cy: pencil.y, r: 12, fill: ACCENT }), 'pencil'),
        svgText(doc, '✎', textAttrs(pencil, 13, '#FFFFFF')),
      );
    },
    label: (p) =>
      `Compass, radius ${length(p.radius)}, pencil at ${spokenDegrees(-p.startAngle)} degrees${sweepFrom === null ? '' : ', drawing'}. Press Enter for a circle, Space to draw an arc.`,
    rigid: (p) => ({ position: p.pivot, rotation: p.startAngle }),
    withRigid: (p, r) => ({ ...p, pivot: r.position, startAngle: r.rotation }),
    pivot: (p) => p.pivot,
    placedAt: (p, centre) => ({ ...p, pivot: sub(centre, { x: p.radius / 2, y: 0 }) }),
    dragPart(part, start, _from, to) {
      if (part !== 'pencil') return null;
      const rel = sub(to, start.pivot);
      if (rel.x === 0 && rel.y === 0) return null;
      return { ...start, radius: clampRadius(distance(start.pivot, to)), startAngle: angleOf(rel) };
    },
    onKey(key, shift, p, actions) {
      const mm = CM / 10;
      if (key === '+' || key === '=' || key === '-' || key === '_') {
        const step = (shift ? 10 : 1) * mm * (key === '-' || key === '_' ? -1 : 1);
        return { ...p, radius: clampRadius(p.radius + step) };
      }
      const pen = DEFAULT_TOOL_STYLE.pen;
      const pageId = actions.host.pageId();
      if (key === 'Enter') {
        insertPenStroke(
          actions.host.engine,
          pageId,
          arcPoints(p.pivot, p.radius, p.startAngle, 2 * Math.PI),
          pen,
          'Draw circle',
        );
        actions.announce(`Drew a circle of radius ${length(p.radius)}`);
        return 'handled';
      }
      if (key === 'Escape' && sweepFrom !== null) {
        sweepFrom = null;
        actions.announce('Arc cancelled');
        return 'handled';
      }
      if (key === ' ') {
        if (sweepFrom === null) {
          sweepFrom = p.startAngle;
          actions.announce('Drawing: turn the pencil with [ and ], then press Space to finish');
          return 'handled';
        }
        const sweep = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, p.startAngle - sweepFrom));
        const from = sweepFrom;
        sweepFrom = null;
        if (sweep === 0) {
          actions.announce('Nothing drawn');
          return 'handled';
        }
        insertPenStroke(
          actions.host.engine,
          pageId,
          arcPoints(p.pivot, p.radius, from, sweep),
          pen,
          'Draw arc',
        );
        actions.announce(`Drew an arc of ${Math.round(Math.abs((sweep * 180) / Math.PI))} degrees`);
        return 'handled';
      }
      return null;
    },
  };
}
