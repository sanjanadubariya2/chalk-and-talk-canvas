import { createContext, use } from 'react';
import { UI_MESSAGES_EN } from './messages.en';
import {
  DEFAULT_LOCALE,
  createTranslator,
  type MessageValues,
  type Translator,
} from './translator';

/** Outside a provider (component tests, galleries) @cat/ui speaks English. */
const ENGLISH_UI = createTranslator({
  locale: DEFAULT_LOCALE,
  catalogues: { [DEFAULT_LOCALE]: UI_MESSAGES_EN },
});

export const I18nContext = createContext<Translator | null>(null);

/** The active translator: `locale`, `dir`, `t`, `parts` and `has`. */
export function useI18n(): Translator {
  return use(I18nContext) ?? ENGLISH_UI;
}

/** The provider's translator, or null outside an `I18nProvider` (apps add their own fallback). */
export function useOptionalI18n(): Translator | null {
  return use(I18nContext);
}

/** `t(id, values)` for the active locale. */
export function useT(): (id: string, values?: MessageValues) => string {
  return useI18n().t;
}
