import { useOptionalI18n } from '@cat/ui';
import { ENGLISH, type AppT, type AppTranslator } from './catalogues';

/** The active translator, or English when rendered outside `AppProviders`. */
export function useAppI18n(): AppTranslator {
  return useOptionalI18n() ?? ENGLISH;
}

/** `t(id, values)` for the active locale, with shell message ids checked by the compiler. */
export function useAppT(): AppT {
  return useAppI18n().t;
}
