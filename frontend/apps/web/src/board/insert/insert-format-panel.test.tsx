import {
  EngineCore,
  createDocument,
  createUuidV7Generator,
  type PersistenceSession,
} from '@cat/canvas-engine';
import { TooltipProvider } from '@cat/ui';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BoardRuntimeContext, type BoardRuntime } from '../board-runtime';
import { InsertFormatPanel } from './InsertFormatPanel';

const PAGE = '01938a4e-0000-7000-8000-000000000001';

function setup(initial?: string) {
  const engine = new EngineCore(
    createDocument({
      boardId: '01938a4e-0000-7000-8000-0000000000b0',
      firstPageId: PAGE,
      now: '2026-12-07T09:00:00.000Z',
      background: { color: '#ffffff', pattern: 'none' },
    }),
    { measureText: () => ({ width: 100, height: 24 }) },
    createUuidV7Generator(),
  );
  const runtime: BoardRuntime = {
    engine,
    session: {} as PersistenceSession,
    localCopyWorks: true,
    showConflict: vi.fn(),
    retrySave: vi.fn(),
    currentPageId: () => PAGE,
    previewVisibility: () => () => undefined,
    visibleCentre: () => ({ x: 600, y: 400 }),
    importDeps: () => null,
    importFile: vi.fn(),
    proposalPort: {} as BoardRuntime['proposalPort'],
  };
  render(
    <TooltipProvider>
      <BoardRuntimeContext value={{ phase: 'ready', runtime }}>
        <InsertFormatPanel {...(initial === undefined ? {} : { initial })} />
      </BoardRuntimeContext>
    </TooltipProvider>,
  );
  const elements = () => Object.values(engine.doc.elements);
  return { engine, elements };
}

describe('Insert a table or diagram window (A4-T10 builders)', () => {
  it('inserts a process flow as one group in the middle of the board, undone in one step', async () => {
    const { engine, elements } = setup('process');
    expect(screen.getByRole('combobox', { name: 'Format' })).toHaveTextContent('Process flow');
    await userEvent.type(
      screen.getByRole('textbox', { name: /Content/ }),
      'Plan{Enter}Do{Enter}Review',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Insert' }));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Process flow inserted in the middle of the board. Undo removes it.',
    );
    const groups = elements().filter((e) => e.type === 'group');
    expect(groups).toHaveLength(1);
    const shapes = elements().filter((e) => e.type === 'shape');
    expect(shapes.map((s) => JSON.stringify(s))).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Plan'),
        expect.stringContaining('Do'),
        expect.stringContaining('Review'),
      ]),
    );
    expect(elements().every((e) => e.pageId === PAGE)).toBe(true);

    engine.commands.undo();
    expect(elements()).toHaveLength(0);
  });

  it('explains what to change instead of inserting when the text does not fit the format', async () => {
    const { elements } = setup('timeline');
    const content = screen.getByRole('textbox', { name: /Content/ });
    await userEvent.type(content, '1969: Moon landing{Enter}Later');
    await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(content).toHaveAccessibleDescription(/This line has no date: Later/);
    expect(content).toHaveAttribute('aria-invalid', 'true');
    expect(elements()).toHaveLength(0);

    await userEvent.clear(content);
    await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(content).toHaveAccessibleDescription(/Type something first\./);
  });

  it('reports the builder’s limits, for example a process flow of one step', async () => {
    const { elements } = setup('process');
    await userEvent.type(screen.getByRole('textbox', { name: /Content/ }), 'Only one step');
    await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(screen.getByRole('textbox', { name: /Content/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(elements()).toHaveLength(0);
  });

  it('switches format and offers the header option for tables only', async () => {
    const { elements } = setup();
    expect(screen.getByRole('checkbox', { name: 'First row is a header' })).toBeChecked();
    await userEvent.click(screen.getByRole('combobox', { name: 'Format' }));
    await userEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'T-chart' }),
    );
    expect(screen.queryByRole('checkbox', { name: 'First row is a header' })).toBeNull();
    await userEvent.type(screen.getByRole('textbox', { name: /Content/ }), 'Pros{Enter}Cons');
    await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(elements().length).toBeGreaterThan(0);
    expect(JSON.stringify(elements())).toContain('Pros');
  });

  it('says tables and diagrams need an open board', () => {
    render(
      <BoardRuntimeContext value={{ phase: 'loading', runtime: null }}>
        <InsertFormatPanel />
      </BoardRuntimeContext>,
    );
    expect(
      screen.getByText(
        'Not available yet. Tables and diagrams can be inserted once the board has opened.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Insert' })).toBeNull();
  });
});
