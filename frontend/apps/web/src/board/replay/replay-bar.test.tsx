import { ToastProvider, TooltipProvider } from '@cat/ui';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardRuntimeContext, type BoardRuntime } from '../board-runtime';
import { resetBoardUi, useBoardUi } from '../board-ui-store';
import type { ReplaySession } from '../canvas/replay';
import { REPLAY_STEP_MS, ReplayBar } from './ReplayBar';

function fakeSession(total: number) {
  const shown: number[] = [];
  const end = vi.fn();
  const session: ReplaySession = { total, show: (n) => void shown.push(n), end };
  return { session, shown, end };
}

/** A runtime whose board history can be changed from the test. */
function fakeRuntime() {
  const listeners = new Set<() => void>();
  const runtime = {
    engine: {
      commands: {
        history: {
          subscribe: (cb: () => void) => {
            listeners.add(cb);
            return () => listeners.delete(cb);
          },
        },
      },
    },
  } as unknown as BoardRuntime;
  return { runtime, change: () => listeners.forEach((cb) => cb()) };
}

function renderBar(runtime: BoardRuntime) {
  render(
    <TooltipProvider>
      <ToastProvider>
        <BoardRuntimeContext value={{ phase: 'ready', runtime }}>
          <ReplayBar />
        </BoardRuntimeContext>
      </ToastProvider>
    </TooltipProvider>,
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  resetBoardUi();
});

describe('replay bar', () => {
  it('shows nothing while no replay runs', () => {
    renderBar(fakeRuntime().runtime);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('plays the page item by item from nothing, and stops at the end', () => {
    const { session, shown } = fakeSession(2);
    act(() => useBoardUi.getState().setReplay(session));
    renderBar(fakeRuntime().runtime);
    const bar = screen.getByRole('toolbar', { name: 'Replay drawing' });
    expect(bar).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop replay' })).toHaveFocus();
    expect(screen.getByText('Item 0 of 2')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(REPLAY_STEP_MS));
    act(() => vi.advanceTimersByTime(REPLAY_STEP_MS));
    act(() => vi.advanceTimersByTime(REPLAY_STEP_MS * 3));
    expect(shown).toEqual([0, 1, 2]);
    expect(screen.getByText('Item 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('steps, scrubs and pauses', () => {
    const { session, shown } = fakeSession(3);
    act(() => useBoardUi.getState().setReplay(session));
    renderBar(fakeRuntime().runtime);
    fireEvent.click(screen.getByRole('button', { name: 'One step forward' }));
    fireEvent.click(screen.getByRole('button', { name: 'One step forward' }));
    fireEvent.click(screen.getByRole('button', { name: 'One step back' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(REPLAY_STEP_MS * 3));
    const slider = screen.getByRole('slider', { name: 'Replay position' });
    expect(slider).toHaveAttribute('aria-valuetext', 'Item 1 of 3');
    fireEvent.change(slider, { target: { value: '3' } });
    expect(shown).toEqual([0, 1, 2, 1, 3]);
  });

  it('ends the replay with Stop or Escape, drawing everything again', () => {
    const first = fakeSession(2);
    act(() => useBoardUi.getState().setReplay(first.session));
    renderBar(fakeRuntime().runtime);
    fireEvent.click(screen.getByRole('button', { name: 'Stop replay' }));
    expect(first.end).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('toolbar')).toBeNull();

    const second = fakeSession(2);
    act(() => useBoardUi.getState().setReplay(second.session));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(second.end).toHaveBeenCalledTimes(1);
    expect(useBoardUi.getState().replay).toBeNull();
  });

  it('stops when the board changes', () => {
    const { session, end } = fakeSession(2);
    const { runtime, change } = fakeRuntime();
    act(() => useBoardUi.getState().setReplay(session));
    renderBar(runtime);
    act(() => change());
    expect(end).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Replay stopped because the board changed.')).toBeInTheDocument();
  });

  it('closes the tray, the command bar and the File menu when it starts', () => {
    useBoardUi.setState({ openTray: 'draw', commandBarOpen: true, fileMenuOpen: true });
    useBoardUi.getState().setReplay(fakeSession(1).session);
    expect(useBoardUi.getState()).toMatchObject({
      openTray: null,
      commandBarOpen: false,
      fileMenuOpen: false,
    });
  });
});
