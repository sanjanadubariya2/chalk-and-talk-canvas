/**
 * Appearance preferences: application appearance (Light, Dark or Auto, ADR-017) and UI density.
 * Auto follows the operating system's prefers-color-scheme setting.
 * Persisted per browser in localStorage; every access is guarded because storage can be
 * unavailable (private windows, blocked site data) and the UI must still render.
 */
export type ThemePreference = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type DensityPreference = 'auto' | 'compact' | 'comfortable' | 'touch';
export type ResolvedDensity = Exclude<DensityPreference, 'auto'>;

export interface AppearancePreferences {
  theme: ThemePreference;
  density: DensityPreference;
}

export const STORAGE_KEY = 'cat.ui.appearance';
export const DEFAULT_PREFERENCES: AppearancePreferences = { theme: 'auto', density: 'auto' };

export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'auto'];
const DENSITIES: readonly DensityPreference[] = ['auto', 'compact', 'comfortable', 'touch'];

export function readPreferences(
  storage: Pick<Storage, 'getItem'> | undefined = safeLocalStorage(),
): AppearancePreferences {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Record<keyof AppearancePreferences, unknown>>;
    return {
      theme: THEME_PREFERENCES.includes(parsed.theme as ThemePreference)
        ? (parsed.theme as ThemePreference)
        : DEFAULT_PREFERENCES.theme,
      density: DENSITIES.includes(parsed.density as DensityPreference)
        ? (parsed.density as DensityPreference)
        : DEFAULT_PREFERENCES.density,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** Returns false when the preference could not be stored; the in-memory value still applies. */
export function writePreferences(
  prefs: AppearancePreferences,
  storage: Pick<Storage, 'setItem'> | undefined = safeLocalStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ResolvedTheme {
  return pref === 'auto' ? (systemDark ? 'dark' : 'light') : pref;
}

/** Large touch screens (interactive flat panels) get touch density; other touch devices comfortable. */
export function resolveDensity(
  pref: DensityPreference,
  env: { coarsePointer: boolean; viewportWidth: number },
): ResolvedDensity {
  if (pref !== 'auto') return pref;
  if (env.coarsePointer && env.viewportWidth >= 1600) return 'touch';
  if (env.coarsePointer) return 'comfortable';
  return 'compact';
}
