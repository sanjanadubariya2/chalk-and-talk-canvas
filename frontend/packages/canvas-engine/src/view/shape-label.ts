import type { ShapeElement, TextElement } from '../model/types';
import { luminance } from './background';

/** Label text on a filled shape: the light and dark choices (AI contract §7.3 rule 6, #121). */
export const LABEL_ON_FILL_LIGHT = '#FFFFFF';
export const LABEL_ON_FILL_DARK = '#1A1A1A';
/** Label text on a shape without a fill (it sits on the page). */
export const LABEL_NO_FILL = '#1E1E1E';

/** WCAG 2.x contrast ratio between two `#RRGGBB` colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Colour of a shape's label (canvas v1 labels have no colour field, so the renderer chooses).
 * On a fill: whichever of `#FFFFFF` and `#1A1A1A` has the higher WCAG contrast ratio against it,
 * dark on a tie, the rule the AI server pairs its fills with (API §8, #121). Without a fill:
 * `#1E1E1E`, as before.
 */
export function shapeLabelColour(fill: string | null | undefined): string {
  if (!fill) return LABEL_NO_FILL;
  return contrastRatio(fill, LABEL_ON_FILL_LIGHT) > contrastRatio(fill, LABEL_ON_FILL_DARK)
    ? LABEL_ON_FILL_LIGHT
    : LABEL_ON_FILL_DARK;
}

/**
 * The text element a shape's label is laid out and drawn as, on the canvas, in PNG export and in
 * SVG export; `null` when the label has no visible text.
 */
export function shapeLabelText(el: ShapeElement): TextElement | null {
  if (!el.label?.paragraphs.some((p) => p.runs.some((r) => r.text.trim()))) return null;
  return {
    ...el,
    type: 'text',
    text: el.label,
    width: el.width,
    fontFamily: 'sans',
    fontSize: 20,
    color: shapeLabelColour(el.fill?.color),
    align: 'center',
  };
}
