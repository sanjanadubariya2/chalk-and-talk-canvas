import { createContext, useContext } from 'react';
import type {
  DensityPreference,
  ResolvedDensity,
  ResolvedTheme,
  ThemePreference,
} from './preferences';

export interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  density: DensityPreference;
  resolvedDensity: ResolvedDensity;
  setDensity: (density: DensityPreference) => void;
  /** False when the browser refused to store the last change (it still applies for this visit). */
  persisted: boolean;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>');
  return value;
}
