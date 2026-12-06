/** Canvas schema v1 limits (§4, §5 invariant 6). Revisited after the A2-T1 measurements. */
export const LIMITS = {
  /** Serialised document size, enforced by the backend (413 above it). */
  maxDocumentBytes: 5 * 1024 * 1024,
  maxElementsPerPage: 10_000,
  maxPages: 100,
  /** Points per stroke; the engine splits longer strokes. */
  maxStrokePoints: 5_000,
  minStrokeSize: 0.5,
  maxStrokeSize: 200,
  minFontSize: 8,
  maxFontSize: 400,
  maxPageTitle: 200,
  minPatternSpacing: 8,
  maxPatternSpacing: 200,
  defaultPatternSpacing: 32,
} as const;
