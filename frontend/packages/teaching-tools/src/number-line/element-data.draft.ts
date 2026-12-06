import { err, ok, type Result } from '../shared/result';
import type { NumberLineConfig } from './number-line';

/**
 * DRAFT (CR-004, not approved). Package-local and NOT exported from the package
 * index (coordination protocol §6). Proposed `data` for a `custom` element with
 * `customType: 'teaching-tools/number-line'` and `customVersion: 1`.
 *
 * Design rules (Lead Architect, 2026-11-22):
 * - Persist the mathematical configuration only. Ticks, labels and arc geometry
 *   are regenerated from it (`numberLineTicks`, `numberLineJump`), never stored.
 * - Values increase left to right in every locale (ADR-013), so there is
 *   deliberately no `direction` / `reversed` field.
 * - The rendered length is the element's own `width` (CustomElement, schema §4.7).
 *   It is not duplicated in `data`.
 *
 * When CR-004 is approved, this becomes the plugin's `dataSchema` (Zod, via the
 * approved A2-T3 mechanism). This hand-written validator mirrors its rules so they
 * are tested now.
 */
export const NUMBER_LINE_CUSTOM_TYPE = 'teaching-tools/number-line';
export const NUMBER_LINE_CUSTOM_VERSION = 1;

export interface NumberLineJumpData {
  readonly from: number;
  readonly to: number;
  /** "#RRGGBB" (schema invariant 5). */
  readonly color: string;
}

export interface NumberLineElementData {
  readonly min: number;
  readonly max: number;
  /** Distance between labelled (major) ticks. */
  readonly majorStep: number;
  /** Minor ticks between majors, integer 0..20. */
  readonly subdivisions: number;
  readonly labels: 'decimal' | 'fraction';
  readonly jumps: readonly NumberLineJumpData[];
  /** Line and label colour, "#RRGGBB". */
  readonly color: string;
}

export const NUMBER_LINE_LIMITS = {
  /** Largest |min| or |max|. Keeps tick values well inside the 12-significant-digit display. */
  maxAbsValue: 1e9,
  maxSubdivisions: 20,
  /** Same cap as `numberLineTicks`. */
  maxTicks: 2000,
  maxJumps: 50,
} as const;

const ALLOWED_KEYS = new Set([
  'min',
  'max',
  'majorStep',
  'subdivisions',
  'labels',
  'jumps',
  'color',
]);
const COLOR = /^#[0-9A-Fa-f]{6}$/;

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export function defaultNumberLineData(): NumberLineElementData {
  return {
    min: 0,
    max: 10,
    majorStep: 1,
    subdivisions: 0,
    labels: 'decimal',
    jumps: [],
    color: '#1F2937',
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validate untrusted `data` (for example from a loaded document). Never throws. */
export function validateNumberLineData(
  input: unknown,
): Result<NumberLineElementData, ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const issue = (path: string, message: string): void => {
    issues.push({ path, message });
  };
  if (!isRecord(input)) return err([{ path: '', message: 'must be an object' }]);

  for (const key of Object.keys(input)) {
    if (!ALLOWED_KEYS.has(key)) {
      const why =
        key === 'ticks' || key === 'labelsText'
          ? 'generated ticks are not persisted; they are derived from the configuration'
          : key === 'direction' || key === 'reversed'
            ? 'number lines always increase left to right (ADR-013)'
            : 'unknown property';
      issue(key, why);
    }
  }

  const { min, max, majorStep, subdivisions, labels, jumps, color } = input;
  const L = NUMBER_LINE_LIMITS;
  if (!isFiniteNumber(min) || Math.abs(min) > L.maxAbsValue)
    issue('min', `must be a number with |min| ≤ ${L.maxAbsValue}`);
  if (!isFiniteNumber(max) || Math.abs(max) > L.maxAbsValue)
    issue('max', `must be a number with |max| ≤ ${L.maxAbsValue}`);
  if (isFiniteNumber(min) && isFiniteNumber(max) && !(max > min))
    issue('max', 'must be greater than min');
  if (!isFiniteNumber(majorStep) || !(majorStep > 0)) issue('majorStep', 'must be a number > 0');
  if (
    !Number.isInteger(subdivisions) ||
    (subdivisions as number) < 0 ||
    (subdivisions as number) > L.maxSubdivisions
  ) {
    issue('subdivisions', `must be a whole number 0..${L.maxSubdivisions}`);
  }
  if (labels !== 'decimal' && labels !== 'fraction')
    issue('labels', "must be 'decimal' or 'fraction'");
  if (typeof color !== 'string' || !COLOR.test(color)) issue('color', 'must be "#RRGGBB"');

  if (
    issues.length === 0 &&
    (((max as number) - (min as number)) / (majorStep as number)) * ((subdivisions as number) + 1) >
      L.maxTicks
  ) {
    issue('majorStep', `too small for this range: more than ${L.maxTicks} ticks`);
  }

  if (!Array.isArray(jumps)) {
    issue('jumps', 'must be an array');
  } else {
    if (jumps.length > L.maxJumps) issue('jumps', `at most ${L.maxJumps} jumps`);
    jumps.forEach((j: unknown, i) => {
      if (!isRecord(j)) return issue(`jumps[${i}]`, 'must be an object');
      for (const k of Object.keys(j))
        if (k !== 'from' && k !== 'to' && k !== 'color')
          issue(`jumps[${i}].${k}`, 'unknown property');
      for (const end of ['from', 'to'] as const) {
        const v = j[end];
        if (!isFiniteNumber(v)) issue(`jumps[${i}].${end}`, 'must be a number');
        else if (isFiniteNumber(min) && isFiniteNumber(max) && (v < min || v > max))
          issue(`jumps[${i}].${end}`, 'must lie within [min, max]');
      }
      if (typeof j.color !== 'string' || !COLOR.test(j.color))
        issue(`jumps[${i}].color`, 'must be "#RRGGBB"');
    });
  }

  return issues.length > 0 ? err(issues) : ok(input as unknown as NumberLineElementData);
}

/** Derive the rendering configuration. `width` is the element's width in world units. */
export function numberLineConfigFromData(
  data: NumberLineElementData,
  width: number,
): NumberLineConfig {
  return {
    min: data.min,
    max: data.max,
    length: width,
    step: data.majorStep,
    subdivisions: data.subdivisions,
    labels: data.labels,
  };
}
