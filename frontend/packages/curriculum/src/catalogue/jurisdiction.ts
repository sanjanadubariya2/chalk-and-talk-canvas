/**
 * Country, education board and level-system structures.
 *
 * Built for many countries. Every board and level system is keyed by an
 * ISO 3166-1 alpha-2 country code, and the filtering and navigation logic is
 * not specific to any one country. Country-specific detail lives in profiles
 * (see `india.ts`).
 *
 * DRAFT, package-local types. Not a shared contract (see the module README).
 */
import { z } from 'zod';

export const countryCodeSchema = z
  .string()
  .regex(/^[A-Z]{2}$/, 'must be an ISO 3166-1 alpha-2 code, e.g. "IN"');
export type CountryCode = z.infer<typeof countryCodeSchema>;

/** Stable slug ids: lowercase letters, digits and `-`, with `/` or `:` as namespace separators. */
export const slugIdSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9][a-z0-9-]*([/:][a-z0-9][a-z0-9-]*)*$/, 'must be a lowercase slug id');

/** BCP 47 language tag (loose check), e.g. "en", "hi", "ur", "mr-IN". */
export const languageTagSchema = z
  .string()
  .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'must be a BCP 47 language tag, e.g. "hi"');

export const countrySchema = z.object({
  code: countryCodeSchema,
  name: z.string().min(1).max(100),
});
export type Country = z.infer<typeof countrySchema>;

export const boardKindSchema = z.enum(['national', 'state', 'regional', 'international', 'other']);

export const educationBoardSchema = z.object({
  /** Namespaced by country, e.g. "in/example-board". */
  id: slugIdSchema,
  countryCode: countryCodeSchema,
  name: z.string().min(1).max(200),
  shortName: z.string().min(1).max(40).optional(),
  kind: boardKindSchema,
  /** Region within the country (state, province) when the board is regional. */
  region: z.string().min(1).max(100).optional(),
});
export type EducationBoard = z.infer<typeof educationBoardSchema>;

export const levelSchema = z.object({
  /** e.g. "in:class-6". Unique within the registry. */
  id: slugIdSchema,
  label: z.string().min(1).max(60),
  /** Sort order within the level system (ascending). */
  order: z.number().int(),
  /** Optional grouping, such as a school stage. */
  stage: z.string().min(1).max(60).optional(),
});
export type Level = z.infer<typeof levelSchema>;

export const levelSystemSchema = z.object({
  id: slugIdSchema,
  countryCode: countryCodeSchema,
  /** What a level is called locally: "Class", "Grade", "Year" and so on. */
  levelNoun: z.string().min(1).max(30),
  levels: z.array(levelSchema).min(1),
});
export type LevelSystem = z.infer<typeof levelSystemSchema>;

export const subjectSchema = z.object({
  id: slugIdSchema,
  label: z.string().min(1).max(100),
});
export type Subject = z.infer<typeof subjectSchema>;

export interface JurisdictionRegistryInput {
  countries: readonly Country[];
  boards: readonly EducationBoard[];
  levelSystems: readonly LevelSystem[];
  subjects?: readonly Subject[];
}

export interface JurisdictionRegistry {
  readonly countries: ReadonlyMap<string, Country>;
  readonly boards: ReadonlyMap<string, EducationBoard>;
  readonly levelSystems: ReadonlyMap<string, LevelSystem>;
  readonly levels: ReadonlyMap<string, Level & { systemId: string }>;
  readonly subjects: ReadonlyMap<string, Subject>;
  boardsForCountry(code: string): EducationBoard[];
  levelOrder(levelId: string): number | undefined;
}

export class RegistryError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid jurisdiction registry: ${problems.join('; ')}`);
    this.name = 'RegistryError';
  }
}

function idOf(raw: unknown): string {
  return typeof raw === 'object' && raw !== null && 'id' in raw
    ? String(raw.id)
    : JSON.stringify(raw);
}

/**
 * Validates and indexes jurisdiction data. Throws `RegistryError` listing every
 * problem found, such as unknown country references, duplicate ids and schema failures.
 */
export function createJurisdictionRegistry(input: JurisdictionRegistryInput): JurisdictionRegistry {
  const problems: string[] = [];
  const countries = new Map<string, Country>();
  const boards = new Map<string, EducationBoard>();
  const levelSystems = new Map<string, LevelSystem>();
  const levels = new Map<string, Level & { systemId: string }>();
  const subjects = new Map<string, Subject>();

  for (const raw of input.countries) {
    const r = countrySchema.safeParse(raw);
    if (!r.success) problems.push(`country ${JSON.stringify(raw)}: ${r.error.issues[0]?.message}`);
    else if (countries.has(r.data.code)) problems.push(`duplicate country ${r.data.code}`);
    else countries.set(r.data.code, r.data);
  }
  for (const raw of input.boards) {
    const r = educationBoardSchema.safeParse(raw);
    if (!r.success) {
      problems.push(`board ${idOf(raw)}: ${r.error.issues[0]?.message}`);
      continue;
    }
    if (boards.has(r.data.id)) problems.push(`duplicate board ${r.data.id}`);
    if (!countries.has(r.data.countryCode)) {
      problems.push(`board ${r.data.id} references unknown country ${r.data.countryCode}`);
    }
    boards.set(r.data.id, r.data);
  }
  for (const raw of input.levelSystems) {
    const r = levelSystemSchema.safeParse(raw);
    if (!r.success) {
      problems.push(`level system ${idOf(raw)}: ${r.error.issues[0]?.message}`);
      continue;
    }
    if (levelSystems.has(r.data.id)) problems.push(`duplicate level system ${r.data.id}`);
    if (!countries.has(r.data.countryCode)) {
      problems.push(`level system ${r.data.id} references unknown country ${r.data.countryCode}`);
    }
    levelSystems.set(r.data.id, r.data);
    for (const level of r.data.levels) {
      if (levels.has(level.id)) problems.push(`duplicate level ${level.id}`);
      levels.set(level.id, { ...level, systemId: r.data.id });
    }
  }
  for (const raw of input.subjects ?? []) {
    const r = subjectSchema.safeParse(raw);
    if (!r.success) problems.push(`subject ${idOf(raw)}: ${r.error.issues[0]?.message}`);
    else if (subjects.has(r.data.id)) problems.push(`duplicate subject ${r.data.id}`);
    else subjects.set(r.data.id, r.data);
  }

  if (problems.length > 0) throw new RegistryError(problems);

  return {
    countries,
    boards,
    levelSystems,
    levels,
    subjects,
    boardsForCountry: (code) => [...boards.values()].filter((b) => b.countryCode === code),
    levelOrder: (levelId) => levels.get(levelId)?.order,
  };
}

export const EMPTY_REGISTRY: JurisdictionRegistry = createJurisdictionRegistry({
  countries: [],
  boards: [],
  levelSystems: [],
});
