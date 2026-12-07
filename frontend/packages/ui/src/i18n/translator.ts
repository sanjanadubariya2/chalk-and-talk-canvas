import { IntlMessageFormat } from 'intl-messageformat';

/**
 * Internationalisation core (A1-T15). Messages are ICU MessageFormat strings, so plurals and
 * selects are written once per language: "{count, plural, one {# page} other {# pages}}".
 * Catalogues map a message id to its text, per locale. English is the source and the fallback:
 * a message missing in another locale shows the English text, never an id or a blank.
 *
 * The v1 language list is a product-owner decision (D2). Only English ships; other catalogues are
 * added after native-speaker review, never machine-translated.
 */
export type Messages = Readonly<Record<string, string>>;
export type Catalogues = Readonly<Record<string, Messages>>;
export type MessageValues = Readonly<Record<string, string | number | Date | boolean>>;
export type TextDirection = 'ltr' | 'rtl';

export const DEFAULT_LOCALE = 'en';

/** Scripts written right to left, by language subtag (used when Intl.Locale has no textInfo). */
const RTL_LANGUAGES = new Set([
  'ar',
  'arc',
  'dv',
  'fa',
  'ha-arab',
  'he',
  'ks',
  'ku-arab',
  'ps',
  'sd',
  'ug',
  'ur',
  'yi',
]);

export function textDirection(locale: string): TextDirection {
  try {
    const info = (new Intl.Locale(locale) as Intl.Locale & { textInfo?: { direction?: string } })
      .textInfo;
    if (info?.direction === 'rtl' || info?.direction === 'ltr') return info.direction;
  } catch {
    /* an invalid tag falls through to the list */
  }
  const lower = locale.toLowerCase();
  const language = lower.split('-')[0] ?? lower;
  return RTL_LANGUAGES.has(language) || RTL_LANGUAGES.has(lower) ? 'rtl' : 'ltr';
}

/**
 * The best supported locale for the user's preferences (for example `navigator.languages`): an
 * exact match, then the same language, then the fallback. Matching ignores case.
 */
export function detectLocale(
  preferred: readonly string[],
  supported: readonly string[],
  fallback: string = DEFAULT_LOCALE,
): string {
  const byLower = new Map(supported.map((s) => [s.toLowerCase(), s]));
  for (const want of preferred) {
    const exact = byLower.get(want.toLowerCase());
    if (exact) return exact;
    const language = want.toLowerCase().split('-')[0];
    const sameLanguage = supported.find((s) => s.toLowerCase().split('-')[0] === language);
    if (sameLanguage) return sameLanguage;
  }
  return byLower.get(fallback.toLowerCase()) ?? fallback;
}

export interface Translator {
  locale: string;
  dir: TextDirection;
  /** The message `id` with `values` filled in. A missing id returns the id itself, and reports it. */
  t: (id: string, values?: MessageValues) => string;
  /**
   * Like `t`, but values may also be elements (a `<code>`, a link, a `<strong>`), so translations
   * can move them within the sentence. Returns the pieces in order.
   */
  parts: <T>(
    id: string,
    values: Readonly<Record<string, MessageValues[string] | T>>,
  ) => (string | T)[];
  has: (id: string) => boolean;
}

export interface TranslatorOptions {
  locale: string;
  catalogues: Catalogues;
  fallbackLocale?: string;
  /** Called once per missing id (tests fail on it; development logs it). */
  onMissing?: (id: string, locale: string) => void;
}

export function createTranslator({
  locale,
  catalogues,
  fallbackLocale = DEFAULT_LOCALE,
  onMissing,
}: TranslatorOptions): Translator {
  const own = catalogues[locale] ?? {};
  const fallback = catalogues[fallbackLocale] ?? {};
  const formats = new Map<string, IntlMessageFormat>();
  const reported = new Set<string>();

  function source(id: string): { text: string; locale: string } | undefined {
    if (Object.hasOwn(own, id)) return { text: own[id] as string, locale };
    if (Object.hasOwn(fallback, id))
      return { text: fallback[id] as string, locale: fallbackLocale };
    return undefined;
  }

  function formatFor(id: string): IntlMessageFormat | undefined {
    const found = source(id);
    if (!found) {
      if (!reported.has(id)) {
        reported.add(id);
        onMissing?.(id, locale);
      }
      return undefined;
    }
    const key = `${found.locale}\u0000${id}`;
    let format = formats.get(key);
    if (!format) {
      format = new IntlMessageFormat(found.text, found.locale, undefined, { ignoreTag: true });
      formats.set(key, format);
    }
    return format;
  }

  return {
    locale,
    dir: textDirection(locale),
    has: (id) => source(id) !== undefined,
    t(id, values) {
      const format = formatFor(id);
      if (!format) return id;
      return String(format.format(values as Record<string, string | number | Date | boolean>));
    },
    parts<T>(id: string, values: Readonly<Record<string, MessageValues[string] | T>>) {
      const format = formatFor(id);
      if (!format) return [id];
      const out = format.format<T>(values as Record<string, string | number | Date | boolean | T>);
      return Array.isArray(out) ? out : [out];
    },
  };
}

/**
 * Checks a catalogue against the English source: every id exists in English, and every message
 * parses as ICU MessageFormat. Returns readable problems; an empty list means it is usable.
 */
export function checkCatalogue(messages: Messages, english: Messages, locale: string): string[] {
  const problems: string[] = [];
  for (const [id, text] of Object.entries(messages)) {
    if (locale !== DEFAULT_LOCALE && !Object.hasOwn(english, id)) {
      problems.push(`${locale}: "${id}" is not in the English catalogue`);
    }
    try {
      new IntlMessageFormat(text, locale, undefined, { ignoreTag: true });
    } catch (error) {
      problems.push(`${locale}: "${id}" is not valid ICU: ${(error as Error).message}`);
    }
  }
  return problems;
}
