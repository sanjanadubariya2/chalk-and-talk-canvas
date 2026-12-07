import { createEngineProposalPort, useCopilotHost, type CopilotHost } from '@cat/ai-assistant';
import {
  EngineCore,
  createDocument,
  createUuidV7Generator,
  type PersistenceSession,
  type SaveState,
} from '@cat/canvas-engine';
import type { ShapeElement } from '@cat/contracts';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ALL_OFF, FeaturesContext, type FeaturesValue } from '../../features/features';
import { BoardRuntimeContext, type BoardRuntime } from '../board-runtime';
import { BoardCopilotHost } from './BoardCopilotHost';

const BOARD = '01938a4e-0000-7000-8000-0000000000b0';
const PAGE = '01938a4e-0000-7000-8000-000000000001';
const SHAPE = '01938a4e-0000-7000-8000-000000000002';

function features(status: FeaturesValue['status'], ai: boolean): FeaturesValue {
  return {
    flags: { ...ALL_OFF, ai },
    status,
    capabilities: undefined,
    error: null,
    checking: false,
    retry: vi.fn(),
  };
}

function saveState(status: SaveState['status']): SaveState {
  return {
    status,
    revision: 7,
    lastSavedAt: null,
    hasUnsavedChanges: status !== 'saved',
    error: null,
    retryAt: null,
    conflict: null,
  };
}

function makeRuntime(flushed: SaveState['status'] = 'saved') {
  const engine = new EngineCore(
    createDocument({
      boardId: BOARD,
      firstPageId: PAGE,
      now: '2026-12-07T09:00:00.000Z',
      background: { color: '#ffffff', pattern: 'none' },
    }),
    { measureText: () => ({ width: 100, height: 24 }) },
    createUuidV7Generator(),
  );
  const session = {
    getState: () => saveState('saved'),
    flush: vi.fn(() => Promise.resolve(saveState(flushed))),
  } as unknown as PersistenceSession;
  const endPreview = vi.fn();
  const previewOperations = vi.fn<(pageId: string, operations: readonly unknown[]) => () => void>(
    () => endPreview,
  );
  const runtime: BoardRuntime = {
    engine,
    session,
    localCopyWorks: true,
    showConflict: vi.fn(),
    retrySave: vi.fn(),
    currentPageId: () => PAGE,
    previewVisibility: () => () => undefined,
    // As BoardCanvas builds it, with the canvas controller's preview.
    proposalPort: createEngineProposalPort({
      engine,
      preview: { previewOperations },
      revision: session,
    }),
    visibleCentre: () => ({ x: 640, y: 360 }),
    importDeps: () => null,
    importFile: vi.fn(),
  };
  return { engine, session, runtime, previewOperations, endPreview };
}

function renderHost(runtime: BoardRuntime | null, value: FeaturesValue) {
  const seen: { current: CopilotHost | null } = { current: null };
  function Probe() {
    seen.current = useCopilotHost();
    return null;
  }
  render(
    <MemoryRouter>
      <FeaturesContext value={value}>
        <BoardRuntimeContext value={{ phase: runtime ? 'ready' : 'loading', runtime }}>
          <BoardCopilotHost boardId={BOARD} title="Fractions">
            <Probe />
          </BoardCopilotHost>
        </BoardRuntimeContext>
      </FeaturesContext>
    </MemoryRouter>,
  );
  const host = () => {
    if (!seen.current) throw new Error('no Copilot host');
    return seen.current;
  };
  return host;
}

const square = (): ShapeElement => ({
  id: SHAPE,
  type: 'shape',
  pageId: PAGE,
  index: 'a0',
  x: 10,
  y: 20,
  rotation: 0,
  opacity: 1,
  locked: false,
  shape: 'rectangle',
  width: 100,
  height: 80,
  stroke: { color: '#1E1E1E', width: 2, dash: 'solid' },
  fill: null,
});

describe('Copilot host on the board screen (A1-T8)', () => {
  it('reports the ai capability honestly, and no client until CR-A6-1', () => {
    expect(renderHost(null, features('loading', false))().capabilities).toEqual({
      status: 'loading',
      aiEnabled: false,
    });
    const off = renderHost(null, features('ready', false))();
    expect(off.capabilities).toEqual({ status: 'ready', aiEnabled: false });
    expect(off.client).toBeNull();
    expect(off.context).toBeNull();
    expect(off.canvasPort).toBeUndefined();
    expect(renderHost(null, features('error', true))().capabilities.aiEnabled).toBe(false);
    expect(renderHost(null, features('ready', true))().capabilities.aiEnabled).toBe(true);
  });

  it('gives the board, page and selection, and follows the selection', () => {
    const { engine, runtime } = makeRuntime();
    engine.commands.insertElements([square()]);
    const host = renderHost(runtime, features('ready', true));
    expect(host().context).toEqual({
      boardId: BOARD,
      boardTitle: 'Fractions',
      pageId: PAGE,
      pageLabel: 'Page 1 of 1',
      selectedElementIds: [],
      lessonId: null,
      lessonTitle: null,
    });
    act(() => engine.selection.set(new Set([SHAPE])));
    expect(host().context?.selectedElementIds).toEqual([SHAPE]);
    act(() => engine.selection.set(new Set()));
    expect(host().context?.selectedElementIds).toEqual([]);
  });

  it('saves before a send, and rejects when the board could not be saved', async () => {
    const saved = makeRuntime('saved');
    await expect(
      renderHost(saved.runtime, features('ready', true))().flushPendingSave?.(),
    ).resolves.toBeUndefined();
    expect(saved.session.flush).toHaveBeenCalledOnce();

    const offline = makeRuntime('offline');
    await expect(
      renderHost(offline.runtime, features('ready', true))().flushPendingSave?.(),
    ).rejects.toThrow(/could not be saved first \(offline\)/);
  });

  it('places suggestions in the middle of the visible board', () => {
    const { runtime } = makeRuntime();
    expect(renderHost(runtime, features('ready', true))().getPlacement?.()).toEqual({
      x: 640,
      y: 360,
    });
  });

  it('previews proposals through the canvas and applies them as one undo step', async () => {
    const { engine, runtime, previewOperations, endPreview } = makeRuntime();
    const port = renderHost(runtime, features('ready', true))().canvasPort;
    if (!port) throw new Error('no canvas port');
    expect(port.boardId).toBe(BOARD);
    expect(port.getSnapshot().revision).toBe(7);

    const plan = {
      proposalId: 'p1',
      pageId: PAGE,
      operations: [{ op: 'insert' as const, element: square() }],
    };
    const end = port.showPreview(plan);
    expect(previewOperations).toHaveBeenCalledWith(PAGE, plan.operations);
    end();
    expect(endPreview).toHaveBeenCalledOnce();
    expect(engine.doc.elements[SHAPE]).toBeUndefined();

    await port.apply(plan);
    expect(engine.doc.elements[SHAPE]).toMatchObject({ shape: 'rectangle' });
    engine.commands.undo();
    expect(engine.doc.elements[SHAPE]).toBeUndefined();
  });
});
