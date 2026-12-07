import { TooltipProvider } from '@cat/ui';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BoardRuntimeContext,
  PICKER_SHAPES,
  resetCanvasTool,
  useCanvasTool,
  type BoardRuntime,
} from '../board-runtime';
import { useBoardUi } from '../board-ui-store';
import { ShapePickerPanel } from './ShapePickerPanel';

afterEach(() => resetCanvasTool());

function renderPicker(runtime: BoardRuntime | null) {
  return render(
    <TooltipProvider>
      <BoardRuntimeContext value={{ phase: runtime ? 'ready' : 'loading', runtime }}>
        <ShapePickerPanel />
      </BoardRuntimeContext>
    </TooltipProvider>,
  );
}

describe('Shapes window', () => {
  it('offers every 2D shape plus lines and arrows, and makes the chosen one the board tool', async () => {
    renderPicker({} as BoardRuntime);
    const all = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(all).toHaveLength(PICKER_SHAPES.length + 2);

    const star = screen.getByRole('button', { name: 'Star' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    useBoardUi.getState().openTrayAt('shapes');
    await userEvent.click(star);
    expect(useCanvasTool.getState().tool).toBe('shape:star');
    // The tray that opened the window gets out of the way of the board.
    expect(useBoardUi.getState().openTray).toBeNull();
    expect(star).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Arrow' }));
    expect(useCanvasTool.getState().tool).toBe('arrow');
  });

  it('sets the sides of a regular polygon and picks the polygon tool', async () => {
    renderPicker({} as BoardRuntime);
    await userEvent.click(screen.getByRole('combobox', { name: /Sides of a regular polygon/ }));
    await userEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: '8 sides' }),
    );
    expect(useCanvasTool.getState()).toMatchObject({ tool: 'shape:polygon', polygonSides: 8 });
    expect(screen.getByRole('button', { name: 'Regular polygon' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says shapes need an open board instead of offering buttons that do nothing', () => {
    renderPicker(null);
    expect(
      screen.getByText(/Not available yet\. Shapes can be placed once the board has opened\./),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Star' })).toBeNull();
  });
});
