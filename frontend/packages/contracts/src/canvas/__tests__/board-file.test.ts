import { describe, expect, it } from 'vitest';
import { BOARD_FILE_LIMITS, BoardFileSchema, parseBoardFile, utf8ByteLength } from '../board-file';
import { BOARD, PAGE } from './fixtures';

// Test fixture (labelled test data): a minimal v1 board file with one embedded 3-byte asset.
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7bff01';
const doc = {
  schemaVersion: 1,
  boardId: BOARD,
  pages: { [PAGE]: { id: PAGE, title: '', background: { color: '#FFFFFF', pattern: 'none' } } },
  pageOrder: [PAGE],
  elements: {},
  meta: { createdAt: '2026-12-07T10:00:00Z', updatedAt: '2026-12-07T10:00:00Z' },
};
const file = {
  format: 'cat-board',
  formatVersion: 1,
  exportedAt: '2026-12-07T10:00:00Z',
  title: 'Fractions',
  document: doc,
  assets: {
    [ASSET]: {
      mimeType: 'image/png',
      originalFilename: 'pie.png',
      byteSize: 3,
      sha256: 'a'.repeat(64),
      data: 'AQID',
    },
  },
};
const text = (v: unknown) => JSON.stringify(v);

describe('board file v1 (AR-T12)', () => {
  it('accepts a valid file, with and without assets', () => {
    expect(parseBoardFile(text(file)).success).toBe(true);
    expect(parseBoardFile(text({ ...file, assets: undefined })).success).toBe(true);
  });

  it('classifies wrong input without throwing', () => {
    expect(parseBoardFile('{not json')).toMatchObject({ success: false, reason: 'not-json' });
    expect(parseBoardFile('[]')).toMatchObject({ reason: 'not-a-board-file' });
    expect(parseBoardFile(text({ ...file, format: 'other' }))).toMatchObject({
      reason: 'not-a-board-file',
    });
    expect(parseBoardFile(text({ ...file, formatVersion: 2 }))).toMatchObject({
      reason: 'newer-version',
    });
  });

  it('refuses a file over the size limit before parsing', () => {
    const big = ' '.repeat(BOARD_FILE_LIMITS.maxFileBytes + 1);
    expect(parseBoardFile(big)).toMatchObject({ success: false, reason: 'too-large' });
  });

  it('rejects unknown keys, bad assets and too many assets', () => {
    expect(BoardFileSchema.safeParse({ ...file, extra: 1 }).success).toBe(false);
    const badAsset = (patch: object) => ({
      ...file,
      assets: { [ASSET]: { ...file.assets[ASSET], ...patch } },
    });
    expect(BoardFileSchema.safeParse(badAsset({ sha256: 'ABC' })).success).toBe(false);
    expect(BoardFileSchema.safeParse(badAsset({ data: 'AQ\\nID' })).success).toBe(false);
    expect(BoardFileSchema.safeParse(badAsset({ data: 'AQI' })).success).toBe(false);
    expect(BoardFileSchema.safeParse(badAsset({ byteSize: -1 })).success).toBe(false);
    expect(
      BoardFileSchema.safeParse({ ...file, assets: { 'not-a-uuid': file.assets[ASSET] } }).success,
    ).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: BOARD_FILE_LIMITS.maxEmbeddedAssets + 1 }, (_, i) => [
        `0193a0b2-7c1e-7a10-9a3e-${i.toString(16).padStart(12, '0')}`,
        file.assets[ASSET],
      ]),
    );
    const r = parseBoardFile(text({ ...file, assets: many }));
    expect(r).toMatchObject({ success: false, reason: 'invalid' });
  });

  it('requires a title and a document object, leaving document validation to the importer', () => {
    expect(BoardFileSchema.safeParse({ ...file, title: '' }).success).toBe(false);
    expect(BoardFileSchema.safeParse({ ...file, document: [] }).success).toBe(false);
    // An older or newer schemaVersion passes the envelope; §4 step 3 migrates or refuses it.
    expect(
      BoardFileSchema.safeParse({ ...file, document: { ...doc, schemaVersion: 7 } }).success,
    ).toBe(true);
  });

  it('counts UTF-8 bytes exactly, including astral characters and lone surrogates', () => {
    // Expected values are what Buffer.byteLength(t, 'utf8') reports (a lone surrogate becomes
    // U+FFFD, 3 bytes).
    const ch = (...codes: number[]) => String.fromCharCode(...codes);
    const eAcute = ch(0xe9);
    const euro = ch(0x20ac);
    const grin = ch(0xd83d, 0xde00);
    const samples: [string, number][] = [
      ['', 0],
      ['abc', 3],
      [eAcute, 2],
      [euro, 3],
      [grin, 4],
      ['a' + euro + grin + eAcute, 10],
      [ch(0xd800) + 'x', 4],
    ];
    for (const [t, bytes] of samples) expect(utf8ByteLength(t)).toBe(bytes);
  });
});
