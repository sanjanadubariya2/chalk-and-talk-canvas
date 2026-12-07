/**
 * Layout of a `teaching-tools/number-line` element in its local frame (CR-004). Pure: the element
 * draws exactly what this returns, and hit-testing uses the same geometry.
 *
 * The line runs along local +x from 0 to `width` (values increase to the right, ADR-013). The
 * label size `unit` follows the element's height:
 *
 * - without jumps the height is 2.6 units: ticks round the line, then the labels below;
 * - with jumps it is 5.6 units: 3 more units above the line for the hop arcs and their labels.
 *
 * `heightFor` gives the height for a unit, so the editor keeps the label size when jumps come or go.
 */
import type { Vec2 } from '@cat/contracts';
import type { NumberLineElementData } from './element-data';
import { numberLineConfigFromData } from './element-data';
import { numberLineJump, numberLineTicks } from './number-line';

const ARC_ZONE = 3;
const ABOVE_LINE = 0.6;
const BELOW_LINE = 2;

const rows = (hasJumps: boolean) => (hasJumps ? ARC_ZONE : 0) + ABOVE_LINE + BELOW_LINE;

/** The element height for label size `unit`. */
export const heightFor = (unit: number, hasJumps: boolean): number => unit * rows(hasJumps);

/** The label size of an element `height` tall. */
export const unitFor = (height: number, hasJumps: boolean): number => height / rows(hasJumps);

/** Rough width of a label in units, for spacing labels out (the renderer has no text metrics). */
const labelWidth = (text: string, size: number) => text.length * 0.6 * size;

export interface LayoutTick {
  readonly x: number;
  readonly y0: number;
  readonly y1: number;
  readonly major: boolean;
}
export interface LayoutLabel {
  readonly text: string;
  readonly at: Vec2;
  readonly size: number;
}
export interface LayoutJump {
  readonly points: readonly Vec2[];
  readonly arrow: readonly Vec2[];
  readonly label: LayoutLabel;
  readonly color: string;
}
export interface NumberLineLayout {
  readonly unit: number;
  readonly baseline: number;
  readonly strokeWidth: number;
  readonly line: readonly [Vec2, Vec2];
  readonly ticks: readonly LayoutTick[];
  readonly labels: readonly LayoutLabel[];
  readonly jumps: readonly LayoutJump[];
}

const ARC_SAMPLES = 24;

export function numberLineLayout(
  data: NumberLineElementData,
  width: number,
  height: number,
): NumberLineLayout {
  const hasJumps = data.jumps.length > 0;
  const unit = unitFor(height, hasJumps);
  const baseline = (hasJumps ? ARC_ZONE * unit : 0) + ABOVE_LINE * unit;
  const strokeWidth = Math.max(1, unit * 0.1);
  const cfg = numberLineConfigFromData(data, width);
  const all = numberLineTicks(cfg);

  const ticks: LayoutTick[] = all.map((t) => {
    const half = (t.level === 'major' ? 0.5 : 0.28) * unit;
    return { x: t.offset, y0: baseline - half, y1: baseline + half, major: t.level === 'major' };
  });

  // Labels: majors always when they fit, thinned to every k-th otherwise; minors (fraction
  // labels) only when every one of them fits at a smaller size.
  const labels: LayoutLabel[] = [];
  const labelY = baseline + 1.25 * unit;
  const majors = all.filter((t) => t.level === 'major' && t.label !== undefined);
  const majorGap = majors.length > 1 ? (majors[1]?.offset ?? 0) - (majors[0]?.offset ?? 0) : width;
  const widest = Math.max(0, ...majors.map((t) => labelWidth(t.label ?? '', unit)));
  const every = Math.max(1, Math.ceil((widest + unit * 0.6) / Math.max(majorGap, 1e-9)));
  majors.forEach((t, i) => {
    if (i % every === 0)
      labels.push({ text: t.label ?? '', at: { x: t.offset, y: labelY }, size: unit });
  });
  const minors = all.filter((t) => t.level === 'minor' && t.label !== undefined);
  if (minors.length > 0 && every === 1) {
    const minorSize = unit * 0.75;
    const gap = width / Math.max(1, all.length - 1);
    const widestMinor = Math.max(...minors.map((t) => labelWidth(t.label ?? '', minorSize)));
    if (widestMinor + minorSize * 0.4 <= gap) {
      for (const t of minors) {
        labels.push({ text: t.label ?? '', at: { x: t.offset, y: labelY }, size: minorSize });
      }
    }
  }

  // Hop arcs above the line: the apex stays at least 1.2 units below the top for the label.
  const maxApex = Math.max(unit * 0.5, baseline - ABOVE_LINE * unit - 1.2 * unit);
  const jumps: LayoutJump[] = data.jumps.map((j) => {
    const hop = numberLineJump(cfg, j.from, j.to);
    const span = Math.abs(hop.endOffset - hop.startOffset);
    // A quadratic's apex is half its control height.
    const apex = Math.min(span * 0.25, maxApex);
    const c = { x: hop.control.x, y: baseline - 2 * apex };
    const lift = ABOVE_LINE * unit * 0.6;
    const p0 = { x: hop.startOffset, y: baseline - lift };
    const p2 = { x: hop.endOffset, y: baseline - lift };
    const points: Vec2[] = [];
    for (let i = 0; i <= ARC_SAMPLES; i++) {
      const t = i / ARC_SAMPLES;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const d = t * t;
      points.push({ x: a * p0.x + b * c.x + d * p2.x, y: a * p0.y + b * c.y + d * p2.y });
    }
    // Arrowhead at the end, along the curve's final direction.
    const tip = p2;
    const dir = { x: p2.x - c.x, y: p2.y - c.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    const ux = dir.x / len;
    const uy = dir.y / len;
    const size = unit * 0.45;
    const arrow: Vec2[] = [
      tip,
      { x: tip.x - ux * size - uy * size * 0.6, y: tip.y - uy * size + ux * size * 0.6 },
      { x: tip.x - ux * size + uy * size * 0.6, y: tip.y - uy * size - ux * size * 0.6 },
    ];
    const apexY = (p0.y + 2 * c.y + p2.y) / 4;
    return {
      points,
      arrow,
      label: { text: hop.label, at: { x: c.x, y: apexY - 0.7 * unit }, size: unit * 0.85 },
      color: j.color,
    };
  });

  return {
    unit,
    baseline,
    strokeWidth,
    line: [
      { x: 0, y: baseline },
      { x: width, y: baseline },
    ],
    ticks,
    labels,
    jumps,
  };
}
