import { describe, expect, it } from 'vitest';
import { loginPathFor, safeReturnTo } from './return-to';

describe('safeReturnTo', () => {
  it('keeps same-origin app paths with query and hash', () => {
    expect(safeReturnTo('/boards/42?page=2#x')).toBe('/boards/42?page=2#x');
  });

  it.each([
    [null],
    [''],
    ['https://evil.example/boards'],
    ['//evil.example/boards'],
    ['/\\evil.example'],
    ['javascript:alert(1)'],
    ['boards'],
    ['/login'],
    ['/register?returnTo=/x'],
  ])('falls back to /boards for %s', (value) => {
    expect(safeReturnTo(value)).toBe('/boards');
  });
});

describe('loginPathFor', () => {
  it('remembers where the teacher was', () => {
    expect(loginPathFor({ pathname: '/boards/42', search: '?p=1', hash: '' })).toBe(
      '/login?returnTo=%2Fboards%2F42%3Fp%3D1',
    );
  });

  it('marks an ended session', () => {
    expect(loginPathFor({ pathname: '/boards/42', search: '', hash: '' }, { expired: true })).toBe(
      '/login?returnTo=%2Fboards%2F42&expired=1',
    );
  });

  it('omits returnTo for the default page and the auth pages', () => {
    expect(loginPathFor({ pathname: '/boards', search: '', hash: '' })).toBe('/login');
    expect(loginPathFor({ pathname: '/login', search: '?returnTo=x', hash: '' })).toBe('/login');
  });
});
