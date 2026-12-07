import { useLayoutEffect, useMemo, type ReactNode } from 'react';
import { I18nContext } from './i18n-context';
import { createTranslator, type Catalogues } from './translator';

export interface I18nProviderProps {
  locale: string;
  catalogues: Catalogues;
  onMissing?: (id: string, locale: string) => void;
  /** Element that receives `lang` and `dir`. Defaults to <html>. */
  target?: HTMLElement;
  children: ReactNode;
}

/** Mounted once by apps/web. Sets `lang` and `dir` on <html> for the active locale. */
export function I18nProvider({
  locale,
  catalogues,
  onMissing,
  target,
  children,
}: I18nProviderProps) {
  const translator = useMemo(
    () => createTranslator({ locale, catalogues, ...(onMissing ? { onMissing } : {}) }),
    [locale, catalogues, onMissing],
  );
  useLayoutEffect(() => {
    const el = target ?? document.documentElement;
    el.setAttribute('lang', translator.locale);
    el.setAttribute('dir', translator.dir);
  }, [target, translator]);
  return <I18nContext value={translator}>{children}</I18nContext>;
}
