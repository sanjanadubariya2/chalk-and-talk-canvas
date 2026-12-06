/**
 * ISBN-10 / ISBN-13 normalisation and checksum validation.
 * Pure functions; no network lookups.
 */

/** Strips hyphens and spaces and upper-cases a trailing `x`. Does not validate. */
export function normaliseIsbn(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

export function isValidIsbn10(input: string): boolean {
  const isbn = normaliseIsbn(input);
  if (!/^\d{9}[\dX]$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = isbn.charAt(i);
    const value = ch === 'X' ? 10 : Number(ch);
    sum += value * (10 - i);
  }
  return sum % 11 === 0;
}

export function isValidIsbn13(input: string): boolean {
  const isbn = normaliseIsbn(input);
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return sum % 10 === 0;
}

export function isValidIsbn(input: string): boolean {
  return isValidIsbn10(input) || isValidIsbn13(input);
}

/** Converts a valid ISBN-10 to its 978-prefixed ISBN-13 form. Returns null if invalid. */
export function isbn10To13(input: string): string | null {
  if (!isValidIsbn10(input)) return null;
  const core = '978' + normaliseIsbn(input).slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
  return core + String((10 - (sum % 10)) % 10);
}

/** Canonical comparable form: ISBN-13 digits, or null if the input is not a valid ISBN. */
export function canonicalIsbn(input: string): string | null {
  if (isValidIsbn13(input)) return normaliseIsbn(input);
  return isbn10To13(input);
}
