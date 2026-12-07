import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/render-app';
import { openSettingsWindow } from '../windows/open-window';
import {
  ACCESS_STORAGE_KEY,
  DEFAULT_ACCESS,
  applyAccessAttributes,
  readAccessSettings,
  resetAccessSettings,
  useAccessSettings,
} from './access-settings';

const root = document.documentElement;

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  resetAccessSettings();
  for (const a of [
    'data-high-contrast',
    'data-easy-read',
    'data-reduce-motion',
    'data-low-power',
  ]) {
    root.removeAttribute(a);
  }
});

describe('access settings store', () => {
  it('starts with everything off and keeps changes in this browser', () => {
    expect(readAccessSettings()).toEqual(DEFAULT_ACCESS);
    useAccessSettings.getState().set('easyRead', true);
    expect(JSON.parse(localStorage.getItem(ACCESS_STORAGE_KEY) ?? '{}')).toEqual({
      ...DEFAULT_ACCESS,
      easyRead: true,
    });
    expect(readAccessSettings().easyRead).toBe(true);
    expect(useAccessSettings.getState().persisted).toBe(true);
  });

  it('ignores damaged stored values', () => {
    localStorage.setItem(ACCESS_STORAGE_KEY, '{"highContrast":"yes","lowPower":true');
    expect(readAccessSettings()).toEqual(DEFAULT_ACCESS);
    localStorage.setItem(ACCESS_STORAGE_KEY, '{"highContrast":"yes","lowPower":true}');
    expect(readAccessSettings()).toEqual({ ...DEFAULT_ACCESS, lowPower: true });
  });

  it('still applies a change when storage is blocked, and says it is not stored', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    useAccessSettings.getState().set('highContrast', true);
    expect(useAccessSettings.getState()).toMatchObject({ highContrast: true, persisted: false });
  });

  it('maps settings to attributes on the root element', () => {
    const el = document.createElement('div');
    applyAccessAttributes({ ...DEFAULT_ACCESS, highContrast: true, lowPower: true }, el);
    expect(el).toHaveAttribute('data-high-contrast');
    expect(el).toHaveAttribute('data-low-power');
    expect(el).not.toHaveAttribute('data-easy-read');
    applyAccessAttributes(DEFAULT_ACCESS, el);
    expect(el.attributes).toHaveLength(0);
  });
});

describe('Reading and display settings', () => {
  async function openSettings() {
    renderApp({ path: '/boards/demo-layout' });
    await screen.findByRole('toolbar', { name: 'Board dock' });
    openSettingsWindow();
    return screen.findByRole('dialog', { name: 'Settings' });
  }

  it.each([
    ['High contrast', 'data-high-contrast', /thicker focus rings/],
    ['Easy-read text', 'data-easy-read', /no slanted text/],
    ['Reduce motion', 'data-reduce-motion', /device’s own setting still applies/],
    ['Low-power mode', 'data-low-power', /no animations, shadows or blur/],
  ])('%s switches %s on the page and off again', async (name, attribute, hint) => {
    const user = userEvent.setup();
    const win = await openSettings();
    const toggle = within(win).getByRole('switch', { name });
    expect(toggle).toHaveAccessibleDescription(hint);
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(root).toHaveAttribute(attribute);
    await user.click(within(win).getByText(name));
    expect(toggle).not.toBeChecked();
    expect(root).not.toHaveAttribute(attribute);
  });

  it('applies stored settings when the app starts', async () => {
    localStorage.setItem(ACCESS_STORAGE_KEY, JSON.stringify({ ...DEFAULT_ACCESS, easyRead: true }));
    resetAccessSettings();
    const win = await openSettings();
    expect(root).toHaveAttribute('data-easy-read');
    expect(within(win).getByRole('switch', { name: 'Easy-read text' })).toBeChecked();
  });
});
