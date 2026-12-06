import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  readPreferences,
  resolveDensity,
  resolveTheme,
  writePreferences,
  type AppearancePreferences,
  type DensityPreference,
  type ThemePreference,
} from './preferences';
import { ThemeContext, type ThemeContextValue } from './ThemeContext';

function subscribeMedia(query: string) {
  return (onChange: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  };
}
function useMedia(query: string): boolean {
  return useSyncExternalStore(
    subscribeMedia(query),
    () => window.matchMedia(query).matches,
    () => false,
  );
}
function subscribeResize(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

export interface ThemeProviderProps {
  children: ReactNode;
  /** Element that receives data-theme and data-density. Defaults to <html>. */
  target?: HTMLElement;
}

/** Mounted once by apps/web. Applies data-theme and data-density to the root element. */
export function ThemeProvider({ children, target }: ThemeProviderProps) {
  const [prefs, setPrefs] = useState<AppearancePreferences>(() => readPreferences());
  const [persisted, setPersisted] = useState(true);
  const systemDark = useMedia('(prefers-color-scheme: dark)');
  const coarsePointer = useMedia('(pointer: coarse)');
  const viewportWidth = useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth,
    () => 1280,
  );

  const resolvedTheme = resolveTheme(prefs.theme, systemDark);
  const resolvedDensity = resolveDensity(prefs.density, { coarsePointer, viewportWidth });

  useLayoutEffect(() => {
    const el = target ?? document.documentElement;
    el.setAttribute('data-theme', resolvedTheme);
    el.setAttribute('data-density', resolvedDensity);
  }, [target, resolvedTheme, resolvedDensity]);

  const update = useCallback(
    (patch: Partial<AppearancePreferences>) => {
      const next = { ...prefs, ...patch };
      setPrefs(next);
      setPersisted(writePreferences(next));
    },
    [prefs],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: prefs.theme,
      resolvedTheme,
      setTheme: (theme: ThemePreference) => update({ theme }),
      density: prefs.density,
      resolvedDensity,
      setDensity: (density: DensityPreference) => update({ density }),
      persisted,
    }),
    [prefs, resolvedTheme, resolvedDensity, update, persisted],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
