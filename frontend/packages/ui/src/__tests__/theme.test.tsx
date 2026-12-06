import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readPreferences,
  resolveDensity,
  resolveTheme,
  STORAGE_KEY,
  writePreferences,
} from '../theme/preferences';
import { ThemeProvider } from '../theme/ThemeProvider';
import { useTheme } from '../theme/ThemeContext';

const blocked = {
  getItem: (): string | null => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('blocked');
  },
};

describe('appearance preferences', () => {
  afterEach(() => localStorage.clear());

  it('falls back to defaults when storage throws or holds junk', () => {
    expect(readPreferences(blocked)).toEqual({ theme: 'auto', density: 'auto' });
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(readPreferences()).toEqual({ theme: 'auto', density: 'auto' });
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: 'neon', density: 'touch' }));
    expect(readPreferences()).toEqual({ theme: 'auto', density: 'touch' });
    // 'system' was the pre-ADR-017 name of Auto. It is not a valid stored value, so it reads as Auto.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: 'system', density: 'touch' }));
    expect(readPreferences()).toEqual({ theme: 'auto', density: 'touch' });
  });

  it('reports a failed write instead of throwing', () => {
    expect(writePreferences({ theme: 'dark', density: 'auto' }, blocked)).toBe(false);
    expect(writePreferences({ theme: 'dark', density: 'auto' })).toBe(true);
  });

  it('resolves Auto from the system setting and automatic density', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveDensity('auto', { coarsePointer: true, viewportWidth: 1920 })).toBe('touch');
    expect(resolveDensity('auto', { coarsePointer: true, viewportWidth: 1024 })).toBe(
      'comfortable',
    );
    expect(resolveDensity('auto', { coarsePointer: false, viewportWidth: 2560 })).toBe('compact');
    expect(resolveDensity('compact', { coarsePointer: true, viewportWidth: 1920 })).toBe('compact');
  });
});

function Probe() {
  const t = useTheme();
  return (
    <div>
      <span data-testid="state">{`${t.resolvedTheme}/${t.resolvedDensity}/${String(t.persisted)}`}</span>
      <button onClick={() => t.setTheme('dark')}>dark</button>
      <button onClick={() => t.setDensity('touch')}>touch</button>
    </div>
  );
}

describe('ThemeProvider', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
  });

  it('applies and persists theme and density at runtime', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(document.documentElement.dataset['theme']).toBe('light');
    act(() => screen.getByText('dark').click());
    act(() => screen.getByText('touch').click());
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.dataset['density']).toBe('touch');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual({
      theme: 'dark',
      density: 'touch',
    });
  });

  it('Auto follows the operating system setting', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(prefers-color-scheme: dark)',
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('keeps working when storage is blocked, and reports it', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    act(() => screen.getByText('dark').click());
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(screen.getByTestId('state')).toHaveTextContent('dark/compact/false');
  });
});
