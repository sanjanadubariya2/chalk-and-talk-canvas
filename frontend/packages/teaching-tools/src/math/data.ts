/**
 * `teaching-tools/math` data, version 1 (proposal:
 * docs/modules/teaching-tools/proposals/math-custom-element.md).
 *
 * `latex` is untrusted input (plugin-api.md §1.6). It must parse with the package's own TeX-subset
 * parser, which accepts a closed list of commands; it is drawn as plain text and paths through
 * `RenderContext`, never as HTML.
 */
import { HexColorSchema } from '@cat/contracts';
import { z } from 'zod';
import { MATH_LIMITS, parseMath, type MathNode } from './parse';

export const MATH_CUSTOM_TYPE = 'teaching-tools/math';
export const MATH_DATA_VERSION = 1;

export const MATH_FONT_SIZE = { min: 8, max: 200 } as const;

export const MathDataSchema = z.strictObject({
  latex: z
    .string()
    .min(1)
    .max(MATH_LIMITS.maxLength)
    .superRefine((latex, ctx) => {
      const parsed = parseMath(latex);
      if (!parsed.ok) ctx.addIssue({ code: 'custom', message: parsed.error.message });
    }),
  /** World units. */
  fontSize: z.number().min(MATH_FONT_SIZE.min).max(MATH_FONT_SIZE.max),
  color: HexColorSchema,
});

export type MathData = z.infer<typeof MathDataSchema>;

export function defaultMathData(latex = 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'): MathData {
  return { latex, fontSize: 32, color: '#111827' };
}

const POWERS: Readonly<Record<string, string>> = { '2': 'squared', '3': 'cubed' };

/** Spoken form of a formula, for screen readers: "x equals the fraction a over b". */
export function speakMath(node: MathNode): string {
  const say = (n: MathNode): string => {
    switch (n.kind) {
      case 'row':
        return n.items
          .map(say)
          .filter((s) => s !== '')
          .join(' ');
      case 'glyph':
        return n.speech;
      case 'text':
        return n.text.trim();
      case 'space':
        return '';
      case 'bigop':
        return n.speech;
      case 'scripts': {
        const parts = [say(n.base)];
        if (n.sub) parts.push(`sub ${say(n.sub)}`);
        if (n.sup) {
          const sup = say(n.sup);
          parts.push(POWERS[sup] ?? `to the power ${sup},`);
        }
        return parts.join(' ');
      }
      case 'frac':
        return `the fraction ${say(n.num)} over ${say(n.den)}, end fraction`;
      case 'sqrt':
        return n.index
          ? `the root ${say(n.index)} of ${say(n.body)}, end root`
          : `the square root of ${say(n.body)}, end root`;
      case 'fenced':
        return `open bracket ${say(n.body)} close bracket`;
    }
  };
  return say(node).replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}

/** Plain-text description (plugin-api.md §4). */
export function describeMath(data: MathData): string {
  const parsed = parseMath(data.latex);
  return parsed.ok ? `Maths: ${speakMath(parsed.value)}` : 'Maths';
}
