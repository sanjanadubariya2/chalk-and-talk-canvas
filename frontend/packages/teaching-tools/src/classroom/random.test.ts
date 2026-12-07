import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialTeams, pointsReducer, POINTS_LIMITS, teamLabel, type Team } from './points';
import {
  CLASSROOM_LIMITS,
  cryptoRandomInt,
  parseNames,
  randomInRange,
  rollDice,
  shuffle,
  splitIntoTeams,
  type RandomInt,
} from './random';

/** Cycles through 0, 1, 2, … modulo each bound. */
const counter = (): RandomInt => {
  let n = 0;
  return (bound) => n++ % bound;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cryptoRandomInt', () => {
  it('stays in range and uses every value', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = cryptoRandomInt(6);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(6);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });

  it('rejects the incomplete top block, so there is no modulo bias', () => {
    // 2^32 = 4294967296; for bound 6 the limit is 4294967292. 4294967295 must be rejected.
    const values = [4_294_967_295, 4_294_967_293, 7];
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint32Array)[0] = values.shift() ?? 0;
      return array;
    });
    expect(cryptoRandomInt(6)).toBe(1);
    expect(values).toEqual([]);
  });

  it('refuses a bound that is not a positive whole number', () => {
    expect(() => cryptoRandomInt(0)).toThrow(RangeError);
    expect(() => cryptoRandomInt(2.5)).toThrow(RangeError);
    expect(() => cryptoRandomInt(2 ** 33)).toThrow(RangeError);
  });
});

describe('dice and ranges', () => {
  it('rolls 1 to 4 dice, each from 1 to the number of sides', () => {
    expect(rollDice(3, 6, () => 5)).toEqual([6, 6, 6]);
    expect(rollDice(9, 20, () => 0)).toHaveLength(CLASSROOM_LIMITS.maxDice);
    expect(rollDice(0, 4, () => 0)).toEqual([1]);
    for (let i = 0; i < 200; i++) {
      for (const v of rollDice(4, 20, cryptoRandomInt)) {
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(20);
      }
    }
  });

  it('picks whole numbers between both ends, inclusive', () => {
    expect(randomInRange(-3, 3, () => 0)).toBe(-3);
    expect(randomInRange(-3, 3, (b) => b - 1)).toBe(3);
    expect(randomInRange(5, 5, cryptoRandomInt)).toBe(5);
    expect(() => randomInRange(4, 3, cryptoRandomInt)).toThrow(RangeError);
    expect(() => randomInRange(1.5, 3, cryptoRandomInt)).toThrow(RangeError);
  });

  it('shuffles into a permutation and leaves the input alone', () => {
    const input = ['a', 'b', 'c', 'd', 'e'];
    const out = shuffle(input, cryptoRandomInt);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(shuffle(input, () => 0)).toEqual(['b', 'c', 'd', 'e', 'a']);
  });
});

describe('names and teams', () => {
  it('reads names from lines or commas, trims them and keeps duplicates', () => {
    expect(parseNames(' Ana \n\nBo, Cy ,\n  Ana  ').names).toEqual(['Ana', 'Bo', 'Cy', 'Ana']);
    expect(parseNames('Mary   Jane').names).toEqual(['Mary Jane']);
    expect(parseNames('').names).toEqual([]);
  });

  it('bounds the list and the length of each name, and says so', () => {
    const many = Array.from({ length: 205 }, (_, i) => `N${i}`).join('\n');
    expect(parseNames(many)).toMatchObject({ dropped: 5 });
    expect(parseNames(many).names).toHaveLength(CLASSROOM_LIMITS.maxNames);
    const long = parseNames('x'.repeat(70));
    expect(long.truncated).toBe(1);
    expect(long.names[0]).toHaveLength(CLASSROOM_LIMITS.maxNameLength);
    // Cut by characters, not UTF-16 units.
    expect(Array.from(parseNames('😀'.repeat(70)).names[0] ?? '')).toHaveLength(60);
  });

  it('keeps markup as plain text (it is rendered as React text only)', () => {
    expect(parseNames('<img src=x onerror=alert(1)>').names).toEqual([
      '<img src=x onerror=alert(1)>',
    ]);
  });

  it('splits into teams whose sizes differ by at most one, using every name once', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const teams = splitIntoTeams(names, 3, cryptoRandomInt);
    expect(teams.map((t) => t.length).sort()).toEqual([2, 2, 3]);
    expect(teams.flat().sort()).toEqual(names);
    expect(splitIntoTeams(['a', 'b'], 5, counter())).toHaveLength(2);
    expect(splitIntoTeams(names, 99, counter())).toHaveLength(7);
  });
});

describe('team points', () => {
  it('adds and takes points within bounds, renames, adds and removes teams, resets', () => {
    let teams: readonly Team[] = initialTeams();
    teams = pointsReducer(teams, { type: 'add', team: 1, delta: 1 });
    teams = pointsReducer(teams, { type: 'add', team: 1, delta: 1 });
    teams = pointsReducer(teams, { type: 'add', team: 0, delta: -1 });
    expect(teams.map((t) => t.score)).toEqual([-1, 2]);
    expect(pointsReducer(teams, { type: 'add', team: 0, delta: -5000 })[0]?.score).toBe(
      POINTS_LIMITS.minScore,
    );
    teams = pointsReducer(teams, { type: 'rename', team: 0, name: 'Owls' });
    expect(teams[0]?.name).toBe('Owls');
    expect(teamLabel({ name: '  ', score: 0 }, 1)).toBe('Team 2');
    for (let i = 0; i < 10; i++) teams = pointsReducer(teams, { type: 'addTeam' });
    expect(teams).toHaveLength(CLASSROOM_LIMITS.maxTeams);
    for (let i = 0; i < 10; i++) teams = pointsReducer(teams, { type: 'removeTeam' });
    expect(teams).toHaveLength(CLASSROOM_LIMITS.minTeams);
    teams = pointsReducer(teams, { type: 'resetScores' });
    expect(teams.map((t) => t.score)).toEqual([0, 0]);
    expect(teams[0]?.name).toBe('Owls');
  });
});
