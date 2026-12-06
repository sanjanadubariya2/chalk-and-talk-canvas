import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '../test/render-app';
import { clampPosition, resetWindows, useWindows } from './window-store';
import { defined } from '../test/defined';

afterEach(() => {
  resetWindows();
  localStorage.clear();
});

const BOUNDS = { width: 1000, height: 700 };
const spec = (id: string) => ({ id, kind: 'settings' as const, title: id, width: 400 });

describe('window store', () => {
  it('opens windows centred and cascading, and raises one that is already open', () => {
    const { open } = useWindows.getState();
    open(spec('a'), BOUNDS);
    open(spec('b'), BOUNDS);
    const [a, b] = useWindows.getState().windows;
    expect(a).toMatchObject({ x: 300, y: 88, width: 400, minimised: false });
    expect(b).toMatchObject({ x: 324, y: 112 });
    expect(defined(b).z).toBeGreaterThan(defined(a).z);

    useWindows.getState().setMinimised('a', true);
    open(spec('a'), BOUNDS);
    const again = useWindows.getState().windows;
    expect(again).toHaveLength(2);
    expect(again[0]).toMatchObject({ minimised: false, z: useWindows.getState().topZ });
  });

  it('narrows a window to fit a small board area', () => {
    useWindows.getState().open(spec('a'), { width: 360, height: 640 });
    expect(useWindows.getState().windows[0]).toMatchObject({ width: 336, x: 12 });
  });

  it('raises on focus, moves inside the bounds, minimises and closes', () => {
    const s = useWindows.getState();
    s.open(spec('a'), BOUNDS);
    s.open(spec('b'), BOUNDS);
    useWindows.getState().focus('a');
    const { windows, topZ } = useWindows.getState();
    expect(windows.find((w) => w.id === 'a')?.z).toBe(topZ);

    const size = { width: 400, height: 300 };
    useWindows.getState().move('a', { x: -50, y: 9999 }, size, BOUNDS);
    expect(useWindows.getState().windows[0]).toMatchObject({ x: 0, y: 400 });
    useWindows.getState().move('a', { x: 2000, y: -5 }, size, BOUNDS);
    expect(useWindows.getState().windows[0]).toMatchObject({ x: 600, y: 0 });

    useWindows.getState().setMinimised('a', true);
    expect(useWindows.getState().windows[0]?.minimised).toBe(true);
    useWindows.getState().close('a');
    expect(useWindows.getState().windows.map((w) => w.id)).toEqual(['b']);
  });

  it('clamps to the top left when the window is larger than the area', () => {
    expect(clampPosition({ x: 50, y: 50 }, { width: 1200, height: 900 }, BOUNDS)).toEqual({
      x: 0,
      y: 0,
    });
  });
});

async function openSettingsFromMenu() {
  renderApp({ path: '/boards/demo-layout' });
  const more = await screen.findByRole('button', { name: 'More options' });
  await userEvent.click(more);
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Settings' }));
  const win = await screen.findByRole('dialog', { name: 'Settings' });
  return { more, win };
}

describe('tool window', () => {
  it('is a labelled, non-modal dialog that takes focus when it opens', async () => {
    const { win } = await openSettingsFromMenu();
    expect(win).toHaveAttribute('aria-modal', 'false');
    await waitFor(() => expect(win).toHaveFocus());
    // Non-modal: the board stays usable.
    expect(screen.getByRole('toolbar', { name: 'Board dock' })).toBeVisible();
  });

  it('moves by dragging the title bar with a pointer, staying inside the board area', async () => {
    const { win } = await openSettingsFromMenu();
    const start = { x: parseFloat(win.style.left), y: parseFloat(win.style.top) };
    const title = within(win).getByRole('heading', { name: 'Settings' });
    fireEvent.pointerDown(title, { pointerId: 1, clientX: 500, clientY: 100, button: 0 });
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 450, clientY: 160 });
    fireEvent.pointerUp(title, { pointerId: 1, clientX: 450, clientY: 160 });
    expect(parseFloat(win.style.left)).toBe(start.x - 50);
    expect(parseFloat(win.style.top)).toBe(start.y + 60);

    // A drag far outside is clamped to the board area (jsdom: the 1024 × 768 viewport).
    fireEvent.pointerDown(title, { pointerId: 2, clientX: 500, clientY: 100, button: 0 });
    fireEvent.pointerMove(title, { pointerId: 2, clientX: -4000, clientY: -4000 });
    fireEvent.pointerUp(title, { pointerId: 2 });
    expect(win.style.left).toBe('0px');
    expect(win.style.top).toBe('0px');
    // Moves after the pointer is released are ignored.
    fireEvent.pointerMove(title, { pointerId: 2, clientX: 300, clientY: 300 });
    expect(win.style.left).toBe('0px');
  });

  it('moves with the arrow keys on its move handle (Shift for bigger steps)', async () => {
    const { win } = await openSettingsFromMenu();
    const handle = within(win).getByRole('button', { name: 'Move Settings' });
    expect(handle).toHaveAccessibleDescription(/arrow keys/);
    const x = parseFloat(win.style.left);
    const y = parseFloat(win.style.top);
    handle.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(parseFloat(win.style.left)).toBe(x + 10);
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(parseFloat(win.style.top)).toBe(y + 50);
    await userEvent.keyboard('{ArrowLeft}{ArrowUp}');
    expect(parseFloat(win.style.left)).toBe(x);
    expect(parseFloat(win.style.top)).toBe(y + 40);
  });

  it('minimises to its title bar and restores', async () => {
    const { win } = await openSettingsFromMenu();
    expect(within(win).getByRole('group', { name: /App appearance/ })).toBeVisible();
    await userEvent.click(within(win).getByRole('button', { name: 'Minimise Settings' }));
    expect(within(win).queryByRole('group', { name: /App appearance/ })).toBeNull();
    const restore = within(win).getByRole('button', { name: 'Restore Settings' });
    expect(restore).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(restore);
    expect(within(win).getByRole('group', { name: /App appearance/ })).toBeVisible();
  });

  it('closes and returns focus to the button that opened it', async () => {
    const { more, win } = await openSettingsFromMenu();
    await userEvent.click(within(win).getByRole('button', { name: 'Close Settings' }));
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull();
    expect(more).toHaveFocus();
  });
});
