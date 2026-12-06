// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  academicSessionSchema,
  createJurisdictionRegistry,
  indiaClassLevelId,
  indiaStageForClass,
  indiaTextbookDetailsSchema,
  INDIA_LEVEL_SYSTEM,
  RegistryError,
} from '../../index';
import { fixtureRegistry } from '../__fixtures__/catalogue.fixture';

describe('jurisdiction registry', () => {
  it('indexes countries, boards, levels and subjects', () => {
    expect(fixtureRegistry.countries.get('XA')?.name).toBe('Exampleland (fictional)');
    expect(fixtureRegistry.boardsForCountry('IN').map((b) => b.id)).toEqual([
      'in/fixture-board-a',
      'in/fixture-board-b',
    ]);
    expect(fixtureRegistry.levels.get('in:class-6')?.systemId).toBe('in:classes');
    expect(fixtureRegistry.levelOrder('xa:grade-2')).toBe(2);
    expect(fixtureRegistry.levelOrder('nope')).toBeUndefined();
  });

  it('reports every problem at once: unknown country, duplicates, bad codes', () => {
    let error: unknown;
    try {
      createJurisdictionRegistry({
        countries: [
          { code: 'XA', name: 'A' },
          { code: 'XA', name: 'Again' },
          { code: 'xa', name: 'lower' },
        ],
        boards: [
          { id: 'xb/board', countryCode: 'XB', name: 'Orphan', kind: 'national' },
          { id: 'xa/b', countryCode: 'XA', name: 'B', kind: 'state' },
          { id: 'xa/b', countryCode: 'XA', name: 'B again', kind: 'state' },
        ],
        levelSystems: [],
      });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(RegistryError);
    const problems = (error as RegistryError).problems.join('\n');
    expect(problems).toMatch(/duplicate country XA/);
    expect(problems).toMatch(/ISO 3166-1/);
    expect(problems).toMatch(/xb\/board references unknown country XB/);
    expect(problems).toMatch(/duplicate board xa\/b/);
  });
});

describe('India structure profile', () => {
  it('models Class 1 to 12 with NEP 2020 stages and natural order', () => {
    expect(INDIA_LEVEL_SYSTEM.levelNoun).toBe('Class');
    expect(INDIA_LEVEL_SYSTEM.levels).toHaveLength(12);
    expect(INDIA_LEVEL_SYSTEM.levels.map((l) => l.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect([1, 2, 3, 5, 6, 8, 9, 12].map(indiaStageForClass)).toEqual([
      'foundational',
      'foundational',
      'preparatory',
      'preparatory',
      'middle',
      'middle',
      'secondary',
      'secondary',
    ]);
  });

  it('rejects class numbers outside 1 to 12', () => {
    expect(indiaClassLevelId(10)).toBe('in:class-10');
    expect(() => indiaClassLevelId(0)).toThrow(RangeError);
    expect(() => indiaClassLevelId(13)).toThrow(RangeError);
    expect(() => indiaClassLevelId(2.5)).toThrow(RangeError);
  });

  it('validates academic sessions', () => {
    expect(academicSessionSchema.safeParse('2024-25').success).toBe(true);
    expect(academicSessionSchema.safeParse('2099-00').success).toBe(true);
    expect(academicSessionSchema.safeParse('2024-26').success).toBe(false);
    expect(academicSessionSchema.safeParse('2024/25').success).toBe(false);
  });

  it('validates India textbook details, including part numbering', () => {
    expect(
      indiaTextbookDetailsSchema.safeParse({
        authorityKind: 'state-council',
        part: { number: 2, of: 2 },
      }).success,
    ).toBe(true);
    expect(
      indiaTextbookDetailsSchema.safeParse({
        authorityKind: 'state-council',
        part: { number: 3, of: 2 },
      }).success,
    ).toBe(false);
    expect(indiaTextbookDetailsSchema.safeParse({ authorityKind: 'publisher' }).success).toBe(
      false,
    );
  });
});
