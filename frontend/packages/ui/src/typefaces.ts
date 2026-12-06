/**
 * The UI typefaces (ADR-015): Atkinson Hyperlegible Next for interface and body text, Bricolage
 * Grotesque for headings. Self-hosted from @fontsource (SIL OFL 1.1). No other UI typeface is used.
 *
 * These are the only weights the design system defines; src/fonts.css loads exactly these files.
 * Board text fonts (handwriting) are separate: see handwriting.ts.
 */
export const UI_TYPEFACES = {
  body: {
    family: 'Atkinson Hyperlegible Next',
    package: '@fontsource/atkinson-hyperlegible-next',
    weights: [400, 500, 600, 700],
    italicWeights: [400],
  },
  heading: {
    family: 'Bricolage Grotesque',
    package: '@fontsource/bricolage-grotesque',
    weights: [500, 600, 700],
    italicWeights: [],
  },
} as const satisfies Record<
  string,
  {
    family: string;
    package: string;
    weights: readonly number[];
    italicWeights: readonly number[];
  }
>;
