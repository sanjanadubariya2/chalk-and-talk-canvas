import { describe, expect, it } from 'vitest';
import { crossedCheckpoint } from './timer';

describe('crossedCheckpoint (accessibility.md S5)', () => {
  it('fires on each whole minute, then 30 s and 10 s', () => {
    expect(crossedCheckpoint(600_000, 599_900)).toBeNull();
    expect(crossedCheckpoint(540_050, 539_950)).toBe(540_000);
    expect(crossedCheckpoint(540_000, 539_900)).toBeNull();
    expect(crossedCheckpoint(60_050, 59_950)).toBe(60_000);
    expect(crossedCheckpoint(45_000, 44_900)).toBeNull();
    expect(crossedCheckpoint(30_050, 29_950)).toBe(30_000);
    expect(crossedCheckpoint(10_050, 9_950)).toBe(10_000);
    expect(crossedCheckpoint(5_000, 4_900)).toBeNull();
  });

  it('a late tick that crosses several reports the latest only', () => {
    expect(crossedCheckpoint(600_000, 50)).toBe(10_000);
    expect(crossedCheckpoint(200_000, 100_000)).toBe(120_000);
  });

  it('never fires at the start, at zero or when time goes up', () => {
    expect(crossedCheckpoint(300_000, 300_000)).toBeNull();
    expect(crossedCheckpoint(100, 0)).toBeNull();
    expect(crossedCheckpoint(50_000, 110_000)).toBeNull();
  });
});
