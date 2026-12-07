import {
  EngineCore,
  createDocument,
  createUuidV7Generator,
  type CanvasDocument,
  type PersistenceSession,
  type VisibilityPlan,
} from '@cat/canvas-engine';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { TooltipProvider, ToastProvider } from '@cat/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetWindows, useWindows } from '../../windows/window-store';
import { PageBar } from '../BoardBottomBars';
import { BoardRuntimeContext, type BoardRuntime } from '../board-runtime';
import { BackgroundPanel } from './BackgroundPanel';

afterEach(() => resetWindows());

const PAGE = '01938a4e-0000-7000-8000-000000000001';
const STROKE = '01938a4e-0000-7000-8000-000000000002';

/** A Paper page with one charcoal pen stroke, which is hard to see on Graphite. */
function board(): CanvasDocument {
  const doc = createDocument({
    boardId: '01938a4e-0000-7000-8000-0000000000b0',
    firstPageId: PAGE,
    now: '2026-12-07T09:00:00.000Z',
    background: { color: '#ffffff', pattern: 'none' },
  });
  return {
    ...doc,
    elements: {
      [STROKE]: {
        id: STROKE,
        type: 'stroke',
        pageId: PAGE,
        index: 'a0',
        x: 0,
        y: 0,
        rotation: 0,
        opacity: 1,
        locked: false,
        tool: 'pen',
        color: '#111827',
        size: 4,
        smoothing: 0.5,
        isComplete: true,
        points: [0, 0, 0.5, 40, 40, 0.5],
      },
    } as CanvasDocument['elements'],
  };
}

function setup() {
  const engine = new EngineCore(
    board(),
    { measureText: () => ({ width: 100, height: 40 }) },
    createUuidV7Generator(),
  );
  const endPreview = vi.fn();
  const previewVisibility = vi.fn<(plan: VisibilityPlan) => () => void>(() => endPreview);
  const runtime: BoardRuntime = {
    engine,
    session: {} as PersistenceSession,
    localCopyWorks: true,
    showConflict: vi.fn(),
    retrySave: vi.fn(),
    currentPageId: () => PAGE,
    previewVisibility,
    visibleCentre: () => ({ x: 0, y: 0 }),
    importDeps: () => null,
    importFile: vi.fn(),
    proposalPort: {} as BoardRuntime['proposalPort'],
  };
  const view = render(
    <BoardRuntimeContext value={{ phase: 'ready', runtime }}>
      <BackgroundPanel />
    </BoardRuntimeContext>,
  );
  const stroke = () => engine.doc.elements[STROKE] as { color: string };
  return { engine, previewVisibility, endPreview, stroke, ...view };
}

describe('Page background window (A1-T11)', () => {
  it('changes the page background and pattern as undoable steps, never recolouring content', async () => {
    const { engine, stroke } = setup();
    expect(screen.getByRole('radio', { name: 'Paper' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Graphite' }));
    expect(engine.doc.pages[PAGE]?.background).toEqual({ color: '#1a1f25', pattern: 'none' });
    await userEvent.click(screen.getByRole('radio', { name: 'Grid' }));
    expect(engine.doc.pages[PAGE]?.background).toMatchObject({ color: '#1a1f25', pattern: 'grid' });
    expect(stroke().color).toBe('#111827');
    expect(screen.getByRole('radio', { name: 'Grid' })).toBeChecked();

    engine.commands.undo();
    expect(await screen.findByRole('radio', { name: 'Plain' })).toBeChecked();
    engine.commands.undo();
    expect(await screen.findByRole('radio', { name: 'Paper' })).toBeChecked();
  });

  it('offers Improve visibility, previews, and applies the new colours as one undo step', async () => {
    const { engine, previewVisibility, endPreview, stroke } = setup();
    await userEvent.click(screen.getByRole('radio', { name: 'Graphite' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 item may be hard to see on this background.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Improve visibility' }));
    const plan = previewVisibility.mock.calls[0]?.[0];
    expect(plan?.changes).toEqual([
      expect.objectContaining({ id: STROKE, target: 'color', from: '#111827' }),
    ]);
    expect(stroke().color).toBe('#111827');
    expect(screen.getByRole('status')).toHaveTextContent('Nothing has changed yet.');

    await userEvent.click(screen.getByRole('button', { name: 'Apply new colours' }));
    expect(stroke().color).toBe(plan?.changes[0]?.to);
    expect(endPreview).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Recoloured 1 item.');

    engine.commands.undo();
    expect(stroke().color).toBe('#111827');
    expect(engine.doc.pages[PAGE]?.background.color).toBe('#1a1f25');
  });

  it('cancels a preview without changing anything, and keeps colours when asked', async () => {
    const { endPreview, stroke } = setup();
    await userEvent.click(screen.getByRole('radio', { name: 'Chalkboard' }));
    await userEvent.click(screen.getByRole('button', { name: 'Improve visibility' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(endPreview).toHaveBeenCalledTimes(1);
    expect(stroke().color).toBe('#111827');
    await userEvent.click(screen.getByRole('button', { name: 'Keep colours' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('never applies a plan the board has moved past', async () => {
    const { engine, stroke } = setup();
    await userEvent.click(screen.getByRole('radio', { name: 'Graphite' }));
    await userEvent.click(screen.getByRole('button', { name: 'Improve visibility' }));
    engine.commands.updateElements([{ id: STROKE, changes: { color: '#ff0000' } }]);
    await userEvent.click(screen.getByRole('button', { name: 'Apply new colours' }));
    expect(screen.getByRole('alert')).toHaveTextContent('nothing was recoloured');
    expect(stroke().color).toBe('#ff0000');
  });

  it('says it needs an open board', () => {
    render(
      <BoardRuntimeContext value={{ phase: 'loading', runtime: null }}>
        <BackgroundPanel />
      </BoardRuntimeContext>,
    );
    expect(screen.getByText(/Not available yet\. Backgrounds can be changed/)).toBeVisible();
  });
});

describe('Page background button (Pages bar)', () => {
  const bar = (runtime: BoardRuntime | null) =>
    render(
      // The page controls keep the page on screen in the URL (A1-T14).
      <MemoryRouter>
        <TooltipProvider>
          <ToastProvider>
            <BoardRuntimeContext value={{ phase: runtime ? 'ready' : 'loading', runtime }}>
              <PageBar />
            </BoardRuntimeContext>
          </ToastProvider>
        </TooltipProvider>
      </MemoryRouter>,
    );

  it('opens the Page background window once the board is open', async () => {
    bar({} as BoardRuntime);
    await userEvent.click(screen.getByRole('button', { name: 'Page background' }));
    expect(useWindows.getState().windows).toEqual([
      expect.objectContaining({ kind: 'background', title: 'Page background' }),
    ]);
  });

  it('explains itself while the board is still opening', () => {
    bar(null);
    expect(screen.getByRole('button', { name: 'Page background' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });
});
