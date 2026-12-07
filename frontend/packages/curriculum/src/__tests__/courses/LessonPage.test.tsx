import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeCurriculumServer } from './fakeServer';
import { renderAt } from './renderAt';

function seedLesson(
  extra: Parameters<ReturnType<typeof createFakeCurriculumServer>['seed']['lesson']>[2] = {},
) {
  const server = createFakeCurriculumServer();
  const course = server.seed.course('Algebra');
  const unit = server.seed.unit(course.id, 'Numbers');
  const lesson = server.seed.lesson(unit.id, 'Integers', extra);
  return { server, lesson };
}

describe('LessonPage', () => {
  it('saves only the fields that changed', async () => {
    const user = userEvent.setup();
    const { server, lesson } = seedLesson({ objectives: 'Order integers' });
    renderAt(`/lessons/${lesson.id}`, server);
    const notes = await screen.findByRole('textbox', { name: 'Notes' });
    expect(screen.getByRole('button', { name: 'Save lesson' })).toBeDisabled();
    await user.type(notes, 'Use a number line');
    await user.type(screen.getByRole('textbox', { name: /Duration/ }), '45');
    await user.click(screen.getByRole('button', { name: 'Save lesson' }));

    expect(await screen.findByText('Lesson saved')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      {
        method: 'PATCH',
        path: `/lessons/${lesson.id}`,
        body: { notes: 'Use a number line', durationMinutes: 45 },
      },
    ]);
  });

  it('refuses a duration outside 1 to 600 minutes', async () => {
    const user = userEvent.setup();
    const { server, lesson } = seedLesson();
    renderAt(`/lessons/${lesson.id}`, server);
    await user.type(await screen.findByRole('textbox', { name: /Duration/ }), '0');
    await user.click(screen.getByRole('button', { name: 'Save lesson' }));
    expect(screen.getByText('Enter whole minutes from 1 to 600.')).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('creates a board for the lesson and opens it', async () => {
    const user = userEvent.setup();
    const { server, lesson } = seedLesson();
    renderAt(`/lessons/${lesson.id}`, server);
    await user.click(await screen.findByRole('button', { name: 'Create board for lesson' }));
    const open = await screen.findByRole('link', { name: 'Open board' });
    expect(server.writes()).toEqual([
      { method: 'POST', path: `/lessons/${lesson.id}/board`, body: undefined },
    ]);
    await user.click(open);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/boards\/b-/);
  });

  it('links an existing board, then unlinks it', async () => {
    const user = userEvent.setup();
    const { server, lesson } = seedLesson();
    const board = server.seed.board('Number line warm-up');
    renderAt(`/lessons/${lesson.id}`, server);
    await user.click(await screen.findByRole('button', { name: 'Link an existing board' }));
    const dialog = await screen.findByRole('dialog', { name: 'Link a board' });
    await user.click(
      await within(dialog).findByRole('button', { name: 'Link Number line warm-up' }),
    );

    expect(await screen.findByRole('link', { name: 'Open board' })).toHaveAttribute(
      'href',
      `/boards/${board.id}`,
    );
    await user.click(screen.getByRole('button', { name: 'Unlink' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Unlink board?' })).getByRole('button', {
        name: 'Unlink',
      }),
    );
    expect(
      await screen.findByRole('button', { name: 'Create board for lesson' }),
    ).toBeInTheDocument();
    expect(server.writes().map((w) => w.body)).toEqual([{ boardId: board.id }, { boardId: null }]);
  });

  it('says adding resources is not available yet', async () => {
    const { server, lesson } = seedLesson();
    renderAt(`/lessons/${lesson.id}`, server);
    expect(await screen.findByText(/Adding resources is not available yet/)).toBeInTheDocument();
  });
});
