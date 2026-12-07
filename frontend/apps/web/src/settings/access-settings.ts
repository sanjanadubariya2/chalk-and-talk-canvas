import { create } from 'zustand';

/**
 * Appearance and access settings (A1-T18): UI state in Zustand, kept in this browser. They change
 * the interface only (through attributes on <html>, styled by @cat/ui `access.css`), never board
 * content, ink or page backgrounds. Every storage access is guarded: blocked storage keeps the
 * setting for this visit and says so.
 */
export interface AccessSettings {
  /** Hairlines as control outlines, secondary text at full strength, thicker focus rings. */
  highContrast: boolean;
  /** More space between letters, words and lines, and no slanted text. */
  easyRead: boolean;
  /** No animations or transitions, whatever the device setting. */
  reduceMotion: boolean;
  /** Reduce motion plus no shadows, blur or translucency, for older panels. */
  lowPower: boolean;
}

export const ACCESS_STORAGE_KEY = 'cat.ui.access';
export const DEFAULT_ACCESS: AccessSettings = {
  highContrast: false,
  easyRead: false,
  reduceMotion: false,
  lowPower: false,
};
const KEYS = Object.keys(DEFAULT_ACCESS) as (keyof AccessSettings)[];

/** The <html> attribute for each setting. */
export const ACCESS_ATTRIBUTE: Record<keyof AccessSettings, string> = {
  highContrast: 'data-high-contrast',
  easyRead: 'data-easy-read',
  reduceMotion: 'data-reduce-motion',
  lowPower: 'data-low-power',
};

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function readAccessSettings(): AccessSettings {
  try {
    const raw = storage()?.getItem(ACCESS_STORAGE_KEY);
    if (!raw) return DEFAULT_ACCESS;
    const parsed = JSON.parse(raw) as Partial<Record<keyof AccessSettings, unknown>>;
    return Object.fromEntries(
      KEYS.map((k) => [k, typeof parsed[k] === 'boolean' ? parsed[k] : DEFAULT_ACCESS[k]]),
    ) as unknown as AccessSettings;
  } catch {
    return DEFAULT_ACCESS;
  }
}

function writeAccessSettings(settings: AccessSettings): boolean {
  try {
    const s = storage();
    if (!s) return false;
    s.setItem(ACCESS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

interface AccessStore extends AccessSettings {
  /** False when the last change could not be stored; it still applies until the page closes. */
  persisted: boolean;
  set: (key: keyof AccessSettings, on: boolean) => void;
}

export const useAccessSettings = create<AccessStore>()((set, get) => ({
  ...readAccessSettings(),
  persisted: true,
  set: (key, on) => {
    const { highContrast, easyRead, reduceMotion, lowPower } = get();
    const next: AccessSettings = { highContrast, easyRead, reduceMotion, lowPower, [key]: on };
    set({ ...next, persisted: writeAccessSettings(next) });
  },
}));

/** Applies the settings to `el` (default <html>) as data attributes. */
export function applyAccessAttributes(settings: AccessSettings, el: HTMLElement): void {
  for (const k of KEYS) {
    if (settings[k]) el.setAttribute(ACCESS_ATTRIBUTE[k], '');
    else el.removeAttribute(ACCESS_ATTRIBUTE[k]);
  }
}

/** Test seam: back to the stored values (or the defaults). */
export function resetAccessSettings(): void {
  useAccessSettings.setState({ ...readAccessSettings(), persisted: true });
}
