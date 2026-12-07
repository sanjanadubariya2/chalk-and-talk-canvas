import {
  DEFAULT_LOCALE,
  UI_MESSAGES_EN,
  createTranslator,
  detectLocale,
  type Catalogues,
  type MessageValues,
  type TextDirection,
} from '@cat/ui';
import { WEB_MESSAGES_EN } from './messages.en';

/** Every message the app shows in English: @cat/ui's and the shell's. */
export const APP_MESSAGES_EN = { ...UI_MESSAGES_EN, ...WEB_MESSAGES_EN };

/**
 * The shipped catalogues, by BCP 47 tag. English only until the product owner decides the v1
 * languages (D2); each new catalogue needs native-speaker review.
 */
export const APP_CATALOGUES: Catalogues = { [DEFAULT_LOCALE]: APP_MESSAGES_EN };

export const SUPPORTED_LOCALES: readonly string[] = Object.keys(APP_CATALOGUES);

/** A shell message id. Typing ids catches a typo at compile time instead of on screen. */
export type MessageId = keyof typeof WEB_MESSAGES_EN;

export type AppT = (id: MessageId, values?: MessageValues) => string;

/** The app's translator, with message ids checked by the compiler. */
export interface AppTranslator {
  locale: string;
  dir: TextDirection;
  t: AppT;
  parts: <T>(
    id: MessageId,
    values: Readonly<Record<string, MessageValues[string] | T>>,
  ) => (string | T)[];
}

/** The locale to show: the browser's preferred languages matched to the shipped catalogues. */
export function detectAppLocale(
  preferred: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages,
): string {
  return detectLocale(preferred, SUPPORTED_LOCALES, DEFAULT_LOCALE);
}

/** English, for code that runs outside the providers (and for tests of plain functions). */
export const ENGLISH: AppTranslator = createTranslator({
  locale: DEFAULT_LOCALE,
  catalogues: APP_CATALOGUES,
});

/**
 * What a missing message id does: tests fail, development warns, production shows the id.
 * Ids are typed, so this only catches ids built at run time.
 */
export function reportMissingMessage(id: string, locale: string): void {
  if (import.meta.env.MODE === 'test') {
    throw new Error(`Missing message "${id}" for locale "${locale}" (A1-T15)`);
  }
  if (import.meta.env.DEV) console.warn(`Missing message "${id}" for locale "${locale}"`);
}
