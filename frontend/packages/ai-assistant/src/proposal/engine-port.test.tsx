/**
 * A6-T3: the proposal port against the real canvas engine (`EngineCore`) and the real
 * `CanvasController`. Only the renderer is a recording stand-in (jsdom has no WebGL); the
 * document, the checks, the history and the ghost list are the engine's own.
 * Proposals are the labelled contract fixtures (TEST FIXTURES, src/test-support/fixtures.ts).
 */
import {
  CommandError,
  createDocument,
  createPage,
  createUuidV7Generator,
  EngineCore,
  SelectTool,
  type CanvasDocument,
  type Element,
} from '@cat/canvas-engine';
import { CanvasController, type OperationGhost, type Renderer } from '@cat/canvas-engine/view';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CanvasProposal } from '../protocol/schemas';
import {
  BOARD_ID,
  PAGE_2_ID,
  PAGE_ID,
  STROKE_ID,
  TEXT_ID,
  baseDocument,
  fixtureJson,
} from '../test-support/fixtures';
import { ProposalPreviewCard } from '../ui/ProposalPreviewCard';
import { parseProposal } from '../validation/proposal-validation';
import {
  createEngineProposalPort,
  PROPOSAL_UNDO_LABEL,
  ProposalCanvasError,
  type OperationPreviewSurface,
} from './engine-port';
import { buildApplyPlan, reviewProposal, type ApplyPlan } from './proposal-review';

const proposal = (name: string): CanvasProposal => {
  const r = parseProposal(fixtureJson(name));
  if (!r.ok) throw new Error(`invalid fixture ${name}`);
  return r.value;
};

/** The contract §17 base document (two pages, a stroke and a text on page 1) as a full v1 document. */
function engineDocument(): CanvasDocument {
  const doc = createDocument({
    boardId: BOARD_ID,
    firstPageId: PAGE_ID,
    now: '2026-12-07T09:00:00.000Z',
  });
  return {
    ...doc,
    pages: { ...doc.pages, [PAGE_2_ID]: createPage(PAGE_2_ID) },
    pageOrder: [PAGE_ID, PAGE_2_ID],
    elements: baseDocument().elements,
  };
}

const noop = (): void => undefined;

/** Records what the controller hands the renderer; draws nothing. */
class RecordingRenderer implements Renderer {
  ghosts: (readonly OperationGhost[])[] = [];
  mount = async () => undefined;
  resize = noop;
  setDocument = noop;
  applyChanges = noop;
  setViewport = noop;
  setPreview = noop;
  setSelection = noop;
  setGhosts(ghosts: readonly OperationGhost[]) {
    this.ghosts.push(ghosts);
  }
  renderFrame() {
    return { scene: false, overlay: false, ink: false };
  }
  destroy = noop;
  get current(): readonly OperationGhost[] {
    return this.ghosts.at(-1) ?? [];
  }
}

function setup(revision = 37) {
  const engine = new EngineCore(
    engineDocument(),
    { measureText: () => ({ width: 100, height: 40 }) },
    createUuidV7Generator(),
  );
  const renderer = new RecordingRenderer();
  const controller = new CanvasController({
    host: document.createElement('div'),
    engine,
    pageId: PAGE_ID,
    tool: new SelectTool(),
    renderer,
    env: {
      requestFrame: () => 1,
      cancelFrame: () => undefined,
      devicePixelRatio: () => 1,
      watchDpr: () => () => undefined,
      observeResize: () => () => undefined,
    },
  });
  const state = { revision };
  const port = createEngineProposalPort({
    engine,
    preview: controller,
    revision: { getState: () => state },
  });
  return { engine, renderer, controller, port, state };
}

function planFor(
  port: ReturnType<typeof setup>['port'],
  p: CanvasProposal,
  accepted = p.operations.map((_, i) => i),
): ApplyPlan {
  const plan = buildApplyPlan(p, port.getSnapshot(), port.boardId, accepted);
  if (!plan.ok) throw new Error('expected a valid plan');
  return plan.value;
}

const onPage = (doc: CanvasDocument, pageId: string): Element[] =>
  Object.values(doc.elements).filter((e) => e.pageId === pageId);

describe('createEngineProposalPort: snapshot', () => {
  it('reads the live engine document, its board and the last confirmed revision', () => {
    const { engine, port, state } = setup(37);
    expect(port.boardId).toBe(BOARD_ID);
    const snapshot = port.getSnapshot();
    expect(snapshot.document).toBe(engine.doc);
    expect(snapshot.revision).toBe(37);

    const worked = proposal('proposal.worked-example');
    expect(reviewProposal(worked, port.getSnapshot(), port.boardId)).toMatchObject({
      valid: true,
      boardChanged: false,
    });
    state.revision = 38;
    expect(reviewProposal(worked, port.getSnapshot(), port.boardId).boardChanged).toBe(true);
  });
});

describe('createEngineProposalPort: apply', () => {
  it('places a proposal as one undo step, above the top element, and selects it', async () => {
    const { engine, port } = setup();
    // An earlier edit by the teacher, which undoing the suggestion must keep.
    engine.commands.updateElements([{ id: TEXT_ID, changes: { x: 140 } }]);
    const before = engine.doc;

    const worked = proposal('proposal.worked-example');
    await port.apply(planFor(port, worked));

    const insertedIds = worked.operations.map((op) => (op.op === 'insert' ? op.element.id : ''));
    const inserted = insertedIds.map((id) => engine.doc.elements[id]);
    expect(inserted.every((e) => e?.pageId === PAGE_ID)).toBe(true);
    // Re-keyed above the page's top element ('a1'), keeping the proposal's order.
    const indexes = inserted.map((e) => e?.index ?? '');
    expect(indexes.every((i) => i > 'a1')).toBe(true);
    expect([...indexes].sort()).toEqual(indexes);
    expect([...engine.selection.get()].sort()).toEqual([...insertedIds].sort());
    expect(engine.commands.history.undoLabel()).toBe(PROPOSAL_UNDO_LABEL);

    // One undo removes the whole suggestion and nothing else.
    expect(engine.commands.undo()).toBe(true);
    expect(engine.doc.elements).toEqual(before.elements);
    expect(engine.doc.elements[TEXT_ID]?.x).toBe(140);
    expect(engine.selection.get().size).toBe(0);
    expect(engine.commands.redo()).toBe(true);
    expect(onPage(engine.doc, PAGE_ID)).toHaveLength(2 + insertedIds.length);
  });

  it('places only the accepted operations', async () => {
    const { engine, port } = setup();
    const mindMap = proposal('proposal.mind-map');
    const accepted = mindMap.operations.map((_, i) => i).filter((i) => i !== 3);
    await port.apply(planFor(port, mindMap, accepted));
    expect(onPage(engine.doc, PAGE_ID)).toHaveLength(2 + accepted.length);
  });

  it('applies updates and deletes, and one undo brings both back', async () => {
    const { engine, port } = setup();
    const before = engine.doc;
    await port.apply(planFor(port, proposal('proposal.update-delete')));
    expect(engine.doc.elements[STROKE_ID]).toBeUndefined();
    expect(engine.doc.elements[TEXT_ID]).not.toEqual(before.elements[TEXT_ID]);
    engine.commands.undo();
    expect(engine.doc.elements).toEqual(before.elements);
  });

  it('rejects with the engine’s typed error and changes nothing when the engine refuses', async () => {
    const { engine, port } = setup();
    const before = engine.doc;
    const plan = planFor(port, proposal('proposal.worked-example'));
    // The elements say page 1, the batch says page 2: plugin-api.md §7 refuses cross-page batches.
    const crossPage: ApplyPlan = { ...plan, pageId: PAGE_2_ID };

    const error = await port.apply(crossPage).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ProposalCanvasError);
    expect(error).toMatchObject({ reason: 'rejected', code: 'invalid' });
    expect((error as ProposalCanvasError).cause).toBeInstanceOf(CommandError);
    expect(engine.doc).toBe(before);
    expect(engine.commands.history.canUndo()).toBe(false);
  });

  it('reports any other failure as failed, never as success', async () => {
    const { engine } = setup();
    const port = createEngineProposalPort({
      engine: {
        get doc() {
          return engine.doc;
        },
        applyOperations: () => {
          throw new TypeError('boom');
        },
      },
      preview: { previewOperations: () => () => undefined },
      revision: { getState: () => ({ revision: 37 }) },
    });
    const plan = planFor(port, proposal('proposal.worked-example'));
    await expect(port.apply(plan)).rejects.toMatchObject({ reason: 'failed', code: null });
  });
});

describe('createEngineProposalPort: preview', () => {
  it('draws a ghost through the controller without touching the document or the history', () => {
    const { engine, renderer, port } = setup();
    const before = engine.doc;
    const worked = proposal('proposal.worked-example');

    const remove = port.showPreview(planFor(port, worked));
    expect(renderer.current).toHaveLength(1);
    expect(renderer.current[0]?.pageId).toBe(PAGE_ID);
    expect(renderer.current[0]?.shown).toHaveLength(worked.operations.length);
    expect(engine.doc).toBe(before);
    expect(engine.commands.history.canUndo()).toBe(false);
    expect(engine.selection.get().size).toBe(0);

    remove();
    expect(renderer.current).toEqual([]);
  });

  it('marks deletions in the ghost', () => {
    const { renderer, port } = setup();
    port.showPreview(planFor(port, proposal('proposal.update-delete')));
    expect(renderer.current[0]?.deleted.map((e) => e.id)).toEqual([STROKE_ID]);
  });

  it('throws the typed error and draws nothing when the engine refuses the batch', () => {
    const { renderer, port } = setup();
    const plan = planFor(port, proposal('proposal.worked-example'));
    expect(() => port.showPreview({ ...plan, pageId: PAGE_2_ID })).toThrow(ProposalCanvasError);
    expect(renderer.ghosts).toEqual([]);
  });
});

describe('ProposalPreviewCard over the engine port', () => {
  it('previews, follows unticking, places as one undo step, and clears the ghost', async () => {
    const { engine, renderer, port } = setup();
    const before = engine.doc;
    const mindMap = proposal('proposal.mind-map');
    render(<ProposalPreviewCard proposal={mindMap} canvasPort={port} demo={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Preview on board' }));
    expect(screen.getByRole('button', { name: 'Hide preview on board' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(renderer.current[0]?.shown).toHaveLength(mindMap.operations.length);
    expect(engine.doc).toBe(before);

    const [firstLine] = screen.getAllByRole('checkbox', { name: 'Add line' });
    if (!firstLine) throw new Error('expected line operations');
    fireEvent.click(firstLine);
    expect(renderer.current).toHaveLength(1);
    expect(renderer.current[0]?.shown).toHaveLength(mindMap.operations.length - 1);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Place on board' }));
    });
    expect(screen.getByText('Placed on the board. Use Undo to remove it.')).toBeInTheDocument();
    expect(renderer.current).toEqual([]);
    expect(onPage(engine.doc, PAGE_ID)).toHaveLength(2 + mindMap.operations.length - 1);

    engine.commands.undo();
    expect(engine.doc.elements).toEqual(before.elements);
  });

  it('removes the ghost when the suggestion is dismissed or the card goes away', () => {
    const { renderer, port } = setup();
    const worked = proposal('proposal.worked-example');
    const { unmount } = render(
      <ProposalPreviewCard proposal={worked} canvasPort={port} demo={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview on board' }));
    expect(renderer.current).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(renderer.current).toEqual([]);
    unmount();

    const second = render(<ProposalPreviewCard proposal={worked} canvasPort={port} demo={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview on board' }));
    expect(renderer.current).toHaveLength(1);
    // Unmounting (closing the tab, leaving the board) never leaves a ghost behind.
    second.unmount();
    expect(renderer.current).toEqual([]);
  });

  it('says so when the engine refuses to preview or to place, and changes nothing', async () => {
    const { engine, port } = setup();
    const before = engine.doc;
    const refusing: OperationPreviewSurface = {
      previewOperations: () => {
        throw new CommandError('limit', 'too many elements');
      },
    };
    const refusingPort = createEngineProposalPort({
      engine: {
        get doc() {
          return engine.doc;
        },
        applyOperations: () => {
          throw new CommandError('limit', 'too many elements');
        },
      },
      preview: refusing,
      revision: { getState: () => ({ revision: 37 }) },
    });
    expect(refusingPort.boardId).toBe(port.boardId);
    render(
      <ProposalPreviewCard
        proposal={proposal('proposal.worked-example')}
        canvasPort={refusingPort}
        demo={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Preview on board' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      "This suggestion can't be previewed on the board.",
    );
    expect(screen.getByRole('button', { name: 'Preview on board' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Place on board' }));
    });
    expect(
      screen.getByText('This suggestion could not be applied safely. Nothing was changed.'),
    ).toBeInTheDocument();
    expect(engine.doc).toBe(before);
  });
});
