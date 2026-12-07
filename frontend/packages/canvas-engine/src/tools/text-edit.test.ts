// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RichText } from '../model/types';
import { editRichText, richTextToPlainText } from './text-tool';

const rich: RichText = {
  paragraphs: [
    { runs: [{ text: 'Half ', bold: true }, { text: 'of ' }, { text: 'ten', italic: true }] },
    { runs: [] },
    { runs: [{ text: 'is five', underline: true }] },
  ],
};

describe('editRichText (text editor overlay)', () => {
  it('returns the same structure for unchanged text', () => {
    expect(editRichText(rich, richTextToPlainText(rich))).toEqual(rich);
  });

  it('keeps the styles of the unchanged prefix and suffix', () => {
    const next = editRichText(rich, 'Half of twenty\n\nis five');
    // 't' is kept from "ten"; the inserted "wenty" continues its italic style.
    expect(next.paragraphs[0]?.runs).toEqual([
      { text: 'Half ', bold: true },
      { text: 'of ' },
      { text: 'twenty', italic: true },
    ]);
    expect(next.paragraphs[1]).toEqual({ runs: [] });
    expect(next.paragraphs[2]?.runs).toEqual([{ text: 'is five', underline: true }]);
  });

  it('takes the following style for text inserted at the start', () => {
    const next = editRichText(rich, 'Exactly Half of ten\n\nis five');
    expect(next.paragraphs[0]?.runs[0]).toEqual({ text: 'Exactly Half ', bold: true });
    expect(next.paragraphs[2]?.runs).toEqual([{ text: 'is five', underline: true }]);
  });

  it('splits a paragraph', () => {
    const next = editRichText(rich, 'Half of ten\n\nis\nfive');
    expect(next.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))).toEqual([
      'Half of ten',
      '',
      'is',
      'five',
    ]);
    expect(next.paragraphs[2]?.runs).toEqual([{ text: 'is', underline: true }]);
    expect(next.paragraphs[3]?.runs).toEqual([{ text: 'five', underline: true }]);
  });

  it('handles plain input, emptying, CRLF and astral characters', () => {
    const plain: RichText = { paragraphs: [{ runs: [] }] };
    expect(editRichText(plain, 'a\r\nb')).toEqual({
      paragraphs: [{ runs: [{ text: 'a' }] }, { runs: [{ text: 'b' }] }],
    });
    expect(editRichText(rich, '')).toEqual({ paragraphs: [{ runs: [] }] });
    const emoji = editRichText({ paragraphs: [{ runs: [{ text: '😀x', bold: true }] }] }, '😀😃x');
    expect(emoji).toEqual({ paragraphs: [{ runs: [{ text: '😀😃x', bold: true }] }] });
  });

  it('keeps markup as literal characters', () => {
    const next = editRichText(rich, '<img src=x onerror=alert(1)>');
    expect(richTextToPlainText(next)).toBe('<img src=x onerror=alert(1)>');
  });
});
