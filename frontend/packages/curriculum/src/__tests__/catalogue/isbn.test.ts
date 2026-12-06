// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  canonicalIsbn,
  isbn10To13,
  isValidIsbn,
  isValidIsbn10,
  isValidIsbn13,
  normaliseIsbn,
} from '../../index';

// Checksum examples only (0-306-40615-2 is the widely published textbook example of ISBN maths).
// They are not catalogue data.
describe('ISBN validation', () => {
  it('accepts valid ISBN-10 values, including an X check digit and separators', () => {
    expect(isValidIsbn10('0-306-40615-2')).toBe(true);
    expect(isValidIsbn10('0306406152')).toBe(true);
    expect(isValidIsbn10('0-8044-2957-X')).toBe(true);
    expect(isValidIsbn10('0 8044 2957 x')).toBe(true);
  });

  it('rejects ISBN-10 values with a bad checksum or shape', () => {
    expect(isValidIsbn10('0-306-40615-3')).toBe(false);
    expect(isValidIsbn10('030640615')).toBe(false);
    expect(isValidIsbn10('X306406152')).toBe(false);
    expect(isValidIsbn10('03064061522')).toBe(false);
  });

  it('accepts valid ISBN-13 values with 978 and 979 prefixes', () => {
    expect(isValidIsbn13('978-0-306-40615-7')).toBe(true);
    expect(isValidIsbn13('9791234567896')).toBe(true);
  });

  it('rejects ISBN-13 values with a bad checksum or a non-Bookland prefix', () => {
    expect(isValidIsbn13('978-0-306-40615-8')).toBe(false);
    expect(isValidIsbn13('9771234567898')).toBe(false); // valid EAN checksum, wrong prefix
    expect(isValidIsbn13('97803064061')).toBe(false);
  });

  it('isValidIsbn accepts either form', () => {
    expect(isValidIsbn('0306406152')).toBe(true);
    expect(isValidIsbn('9780306406157')).toBe(true);
    expect(isValidIsbn('not an isbn')).toBe(false);
    expect(isValidIsbn('')).toBe(false);
  });

  it('converts ISBN-10 to ISBN-13 and canonicalises both forms to the same value', () => {
    expect(normaliseIsbn('0-8044-2957-x')).toBe('080442957X');
    expect(isbn10To13('0-306-40615-2')).toBe('9780306406157');
    expect(isbn10To13('0-306-40615-3')).toBeNull();
    expect(canonicalIsbn('0306406152')).toBe(canonicalIsbn('978-0-306-40615-7'));
    expect(canonicalIsbn('garbage')).toBeNull();
  });
});
