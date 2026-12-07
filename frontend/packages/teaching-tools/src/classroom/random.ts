/**
 * Randomness and list helpers for the classroom widgets (A4-T9). Pure apart from
 * `cryptoRandomInt`, which reads `crypto.getRandomValues`. Every helper takes the random source as
 * a parameter, so tests can make it deterministic.
 */

/** Returns a uniformly distributed integer in `[0, bound)`. */
export type RandomInt = (bound: number) => number;

const TWO_32 = 2 ** 32;

/**
 * Unbiased integer in `[0, bound)` from the Web Crypto generator. Values from the top, incomplete
 * block of the 32-bit range are rejected, so no result is more likely than another (no modulo bias).
 */
export const cryptoRandomInt: RandomInt = (bound) => {
  if (!Number.isInteger(bound) || bound < 1 || bound > TWO_32) {
    throw new RangeError(`bound must be an integer from 1 to 2^32, got ${bound}`);
  }
  const limit = Math.floor(TWO_32 / bound) * bound;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) return value % bound;
  }
};

export const DICE_SIDES = [4, 6, 8, 10, 12, 20] as const;
export type DiceSides = (typeof DICE_SIDES)[number];

export const CLASSROOM_LIMITS = {
  maxDice: 4,
  /** Random number range, both ends inclusive. */
  minNumber: -1_000_000,
  maxNumber: 1_000_000,
  maxNames: 200,
  maxNameLength: 60,
  minTeams: 2,
  maxTeams: 8,
} as const;

/** Rolls `count` dice with `sides` faces each. Each value is 1..sides. */
export function rollDice(count: number, sides: DiceSides, random: RandomInt): number[] {
  const n = Math.min(Math.max(Math.trunc(count), 1), CLASSROOM_LIMITS.maxDice);
  return Array.from({ length: n }, () => random(sides) + 1);
}

/** A random integer from `min` to `max`, both inclusive. Throws when the range is invalid. */
export function randomInRange(min: number, max: number, random: RandomInt): number {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    throw new RangeError('min and max must be integers with min <= max');
  }
  return min + random(max - min + 1);
}

/** A shuffled copy (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], random: RandomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

export interface ParsedNames {
  readonly names: readonly string[];
  /** Lines dropped because the list was full. */
  readonly dropped: number;
  /** Names cut to `maxNameLength`. */
  readonly truncated: number;
}

/**
 * Names from free text: one per line or separated by commas. Spaces are trimmed, blank entries are
 * dropped, and the list is bounded. Duplicates are kept: a class can have two students with the
 * same first name.
 */
export function parseNames(text: string): ParsedNames {
  const entries = text
    .split(/[\n,]/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 0);
  let truncated = 0;
  const names = entries.slice(0, CLASSROOM_LIMITS.maxNames).map((name) => {
    const chars = Array.from(name);
    if (chars.length <= CLASSROOM_LIMITS.maxNameLength) return name;
    truncated++;
    return chars.slice(0, CLASSROOM_LIMITS.maxNameLength).join('');
  });
  return { names, dropped: Math.max(0, entries.length - names.length), truncated };
}

/**
 * Splits names into `teamCount` teams of sizes that differ by at most one, in random order.
 * Returns fewer teams when there are fewer names than teams.
 */
export function splitIntoTeams(
  names: readonly string[],
  teamCount: number,
  random: RandomInt,
): string[][] {
  const count = Math.min(
    Math.max(Math.trunc(teamCount), CLASSROOM_LIMITS.minTeams),
    CLASSROOM_LIMITS.maxTeams,
    Math.max(names.length, 1),
  );
  const teams: string[][] = Array.from({ length: count }, () => []);
  shuffle(names, random).forEach((name, i) => teams[i % count]?.push(name));
  return teams.filter((t) => t.length > 0);
}
