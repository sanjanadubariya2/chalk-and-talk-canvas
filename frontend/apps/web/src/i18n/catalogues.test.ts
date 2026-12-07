// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_MESSAGES_EN, checkCatalogue, createTranslator } from '@cat/ui';
import { describe, expect, it } from 'vitest';
import {
  APP_CATALOGUES,
  APP_MESSAGES_EN,
  ENGLISH,
  SUPPORTED_LOCALES,
  detectAppLocale,
  reportMissingMessage,
} from './catalogues';
import { WEB_MESSAGES_EN } from './messages.en';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The shell's source files, without tests and without the catalogue itself. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'test' ? [] : sourceFiles(full);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    if (full === path.join(SRC, 'i18n', 'messages.en.ts')) return [];
    return [full];
  });
}

describe('English catalogue (A1-T15)', () => {
  it('ships English only until the product owner picks languages (D2)', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en']);
  });

  it('parses every message as ICU MessageFormat', () => {
    expect(checkCatalogue(APP_MESSAGES_EN, APP_MESSAGES_EN, 'en')).toEqual([]);
  });

  it('keeps shell ids apart from @cat/ui ids', () => {
    const shared = Object.keys(WEB_MESSAGES_EN).filter((id) => Object.hasOwn(UI_MESSAGES_EN, id));
    expect(shared).toEqual([]);
    expect(Object.keys(WEB_MESSAGES_EN).filter((id) => id.startsWith('ui.'))).toEqual([]);
  });

  it('writes apostrophes as ’ so ICU does not start a quoted section', () => {
    const ascii = Object.entries(APP_MESSAGES_EN).filter(([, text]) => text.includes("'"));
    expect(ascii).toEqual([]);
  });

  it('has no unused messages: every id appears in the shell source', () => {
    const source = sourceFiles(SRC)
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    const unused = Object.keys(WEB_MESSAGES_EN).filter((id) => !source.includes(`'${id}'`));
    expect(unused).toEqual([]);
  });

  it('formats values and plurals', () => {
    expect(ENGLISH.t('auth.menu.account', { name: 'Ms Rivera' })).toBe('Account: Ms Rivera');
    expect(ENGLISH.t('auth.error.rateLimitedSignInMinutes', { minutes: 1 })).toBe(
      'Too many sign-in attempts. Try again in 1 minute.',
    );
    expect(ENGLISH.t('auth.error.rateLimitedSignInMinutes', { minutes: 3 })).toBe(
      'Too many sign-in attempts. Try again in 3 minutes.',
    );
  });

  it('falls back to English for a locale without a catalogue', () => {
    const french = createTranslator({ locale: 'fr', catalogues: APP_CATALOGUES });
    expect(french.t('layout.skipToContent')).toBe('Skip to content');
    expect(french.t('ui.dialog.close')).toBe('Close');
  });
});

describe('detectAppLocale', () => {
  it('matches the browser languages to the shipped catalogues', () => {
    expect(detectAppLocale(['en-GB', 'fr'])).toBe('en');
  });

  it('uses English when no preferred language ships', () => {
    expect(detectAppLocale(['ar-EG', 'de'])).toBe('en');
    expect(detectAppLocale([])).toBe('en');
  });
});

describe('reportMissingMessage', () => {
  it('fails tests on an id that is not in the catalogue', () => {
    expect(() => reportMissingMessage('nope.missing', 'en')).toThrow(
      /Missing message "nope.missing"/,
    );
  });
});
