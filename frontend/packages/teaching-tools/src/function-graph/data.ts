/**
 * `teaching-tools/function-graph` data, version 1 (proposal:
 * docs/modules/teaching-tools/proposals/function-graph-custom-element.md).
 *
 * The data holds the expressions and the window, not the drawing: the curves are sampled on every
 * render and fitted to the element's box, so resizing never changes `data`. `data` is untrusted
 * input (plugin-api.md §1.6): expressions are parsed by the package's own parser and drawn only as
 * plain text through `RenderContext.text`.
 */
import { HexColorSchema } from '@cat/contracts';
import { z } from 'zod';
import { formatNumber } from '../shared/number-format';
import { GRAPH_EXPRESSION_LIMITS, compileGraphExpression, stripYEquals } from './compile';

export const FUNCTION_GRAPH_CUSTOM_TYPE = 'teaching-tools/function-graph';
export const FUNCTION_GRAPH_DATA_VERSION = 1;

export const FUNCTION_GRAPH_LIMITS = {
  minExpressions: 1,
  maxExpressions: 6,
  /** Largest |value| of a window bound. */
  maxAbsBound: 1_000_000,
  /** Smallest window span. Saving keeps two decimals (schema §2), so spans stay meaningful. */
  minSpan: 0.1,
} as const;

const bound = z
  .number()
  .min(-FUNCTION_GRAPH_LIMITS.maxAbsBound)
  .max(FUNCTION_GRAPH_LIMITS.maxAbsBound);

export const GraphRangeSchema = z
  .strictObject({ min: bound, max: bound })
  .refine((r) => r.max - r.min >= FUNCTION_GRAPH_LIMITS.minSpan, {
    message: `max must be at least ${FUNCTION_GRAPH_LIMITS.minSpan} above min`,
  });

export const GraphExpressionSchema = z.strictObject({
  expr: z
    .string()
    .min(1)
    .max(GRAPH_EXPRESSION_LIMITS.maxLength)
    .superRefine((expr, ctx) => {
      const compiled = compileGraphExpression(expr);
      if (!compiled.ok) ctx.addIssue({ code: 'custom', message: compiled.error.message });
    }),
  color: HexColorSchema,
});

export const FunctionGraphDataSchema = z.strictObject({
  expressions: z
    .array(GraphExpressionSchema)
    .min(FUNCTION_GRAPH_LIMITS.minExpressions)
    .max(FUNCTION_GRAPH_LIMITS.maxExpressions),
  xRange: GraphRangeSchema,
  yRange: GraphRangeSchema,
  showGrid: z.boolean(),
});

export type FunctionGraphData = z.infer<typeof FunctionGraphDataSchema>;
export type GraphExpression = z.infer<typeof GraphExpressionSchema>;

/** Curve colours in order; each meets 3:1 contrast on white (WCAG 1.4.11). */
export const GRAPH_COLORS = ['#1D4ED8', '#B91C1C', '#047857', '#7E22CE', '#C2410C', '#0F766E'];

export function defaultFunctionGraphData(): FunctionGraphData {
  return {
    expressions: [{ expr: 'x^2', color: GRAPH_COLORS[0] ?? '#1D4ED8' }],
    xRange: { min: -10, max: 10 },
    yRange: { min: -10, max: 10 },
    showGrid: true,
  };
}

/** "y = x^2": how an expression is shown and spoken. */
export function equationText(expr: string): string {
  return `y = ${stripYEquals(expr).trim()}`;
}

/** Plain-text description for screen readers and placeholders (plugin-api.md §4). */
export function describeFunctionGraph(data: FunctionGraphData): string {
  const curves = data.expressions.map((e) => equationText(e.expr));
  const list =
    curves.length === 1
      ? (curves[0] ?? '')
      : `${curves.slice(0, -1).join(', ')} and ${curves.at(-1) ?? ''}`;
  const range = (r: { min: number; max: number }) =>
    `${formatNumber(r.min)} to ${formatNumber(r.max)}`;
  return `Graph of ${list}, x from ${range(data.xRange)}, y from ${range(data.yRange)}`;
}
