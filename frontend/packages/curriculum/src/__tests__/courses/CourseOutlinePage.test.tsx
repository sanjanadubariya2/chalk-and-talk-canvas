import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeCurriculumServer } from './fakeServer';
import { renderAt } from './renderAt';

function seedCourse() {
  const server = createFakeCurriculumServer();
  const course = server.seed.course('Algebra', { subject: 'Mathematics' });
  const units = ['Numbers', 'Equations', 'Graphs'].map((t) => server.seed.unit(course.id, t));
  const first = units[0];
  if (!first) throw new Error('no unit');
  const lessons = ['Integers', 'Fractions'].map((t) => server.seed.lesson(first.id, t));
  return { server, course, units, lessons };
}

const unitTitles = () =>
  within(screen.getByRole('list', { name: 'Units' }))
    .getAllByRole('heading', { level: 2 })
    .map((h) => h.textContent);

describe('CourseOutlinePage', () => {
  it('says "Not available yet" when the server has no curriculum', async () => {
    const server = createFakeCurriculumServer({ curriculum: false });
    renderAt('/courses/anything', server);
    expect(await screen.findByText('Not available yet')).toBeInTheDocument();
    expect(server.requests.map((r) => r.path)).toEqual(['/system/capabilities']);
  });

  it('shows the outline in server order', async () => {
    const { server, course } = seedCourse();
    renderAt(`/courses/${course.id}`, server);
    expect(await screen.findByRole('heading', { level: 1, name: 'Algebra' })).toBeInTheDocument();
    expect(unitTitles()).toEqual(['Numbers', 'Equations', 'Graphs']);
    const lessons = screen.getByRole('list', { name: 'Lessons in Numbers' });
    expect(
      within(lessons)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Integers', 'Fractions']);
  });

  it('moves a unit with its button and keeps focus on the moved unit', async () => {
    const user = userEvent.setup();
    const { server, course, units } = seedCourse();
    renderAt(`/courses/${course.id}`, server);
    await user.click(await screen.findByRole('button', { name: 'Move unit Numbers down' }));

    expect(unitTitles()).toEqual(['Equations', 'Numbers', 'Graphs']);
    expect(screen.getByRole('button', { name: 'Move unit Numbers down' })).toHaveFocus();
    expect(screen.getByText('Moved unit Numbers to position 2 of 3.')).toBeInTheDocument();
    await waitFor(() =>
      expect(server.writes()).toContainEqual({
        method: 'PUT',
        path: `/courses/${course.id}/units/order`,
        body: { unitIds: [units[1]?.id, units[0]?.id, units[2]?.id] },
      }),
    );
    expect(server.unitTitles(course.id)).toEqual(['Equations', 'Numbers', 'Graphs']);
  });

  it('moves a lesson with Alt+Arrow keys without moving its unit', async () => {
    const user = userEvent.setup();
    const { server, course, units, lessons } = seedCourse();
    renderAt(`/courses/${course.id}`, server);
    const link = await screen.findByRole('link', { name: 'Fractions' });
    link.focus();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');

    const list = screen.getByRole('list', { name: 'Lessons in Numbers' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Fractions', 'Integers']);
    // At the top, "up" is disabled, so focus lands on the other move button.
    expect(screen.getByRole('button', { name: 'Move lesson Fractions down' })).toHaveFocus();
    expect(unitTitles()).toEqual(['Numbers', 'Equations', 'Graphs']);
    await waitFor(() =>
      expect(server.writes()).toEqual([
        {
          method: 'PUT',
          path: `/units/${units[0]?.id}/lessons/order`,
          body: { lessonIds: [lessons[1]?.id, lessons[0]?.id] },
        },
      ]),
    );
  });

  it('rolls back a refused reorder and says so in a toast', async () => {
    const user = userEvent.setup();
    const { server, course } = seedCourse();
    server.failNext('PUT', /\/units\/order$/, 400, 'VALIDATION_FAILED');
    renderAt(`/courses/${course.id}`, server);
    await user.click(await screen.findByRole('button', { name: 'Move unit Graphs up' }));

    expect(await screen.findByText('Could not reorder units')).toBeInTheDocument();
    await waitFor(() => expect(unitTitles()).toEqual(['Numbers', 'Equations', 'Graphs']));
    expect(server.unitTitles(course.id)).toEqual(['Numbers', 'Equations', 'Graphs']);
  });

  it('moves a unit by drag and drop', async () => {
    const { server, course, units } = seedCourse();
    renderAt(`/courses/${course.id}`, server);
    await screen.findByRole('heading', { level: 1, name: 'Algebra' });
    const rows = within(screen.getByRole('list', { name: 'Units' })).getAllByRole('listitem');
    const unitRows = rows.filter((row) => row.dataset['reorderId']?.startsWith('u-'));
    const [numbers, , graphs] = unitRows;
    if (!numbers || !graphs) throw new Error('rows missing');
    const dataTransfer = { setData: () => undefined, effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(graphs, { dataTransfer });
    fireEvent.dragOver(numbers, { dataTransfer });
    fireEvent.drop(numbers, { dataTransfer });

    await waitFor(() => expect(unitTitles()).toEqual(['Graphs', 'Numbers', 'Equations']));
    await waitFor(() =>
      expect(server.writes()).toContainEqual({
        method: 'PUT',
        path: `/courses/${course.id}/units/order`,
        body: { unitIds: [units[2]?.id, units[0]?.id, units[1]?.id] },
      }),
    );
  });

  it('adds a unit and a lesson, then lists them', async () => {
    const user = userEvent.setup();
    const { server, course } = seedCourse();
    renderAt(`/courses/${course.id}`, server);
    await user.click(await screen.findByRole('button', { name: 'Add unit' }));
    await user.type(screen.getByRole('textbox', { name: /Unit title/ }), 'Statistics');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add unit' }));
    await waitFor(() => expect(unitTitles()).toContain('Statistics'));

    await user.click(screen.getByRole('button', { name: 'Add lesson to Statistics' }));
    await user.type(screen.getByRole('textbox', { name: /Lesson title/ }), 'Mean and median');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Add lesson' }),
    );
    expect(await screen.findByRole('link', { name: 'Mean and median' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/lessons\/l-/),
    );
  });

  it('does not send an empty unit title', async () => {
    const user = userEvent.setup();
    const { server, course } = seedCourse();
    renderAt(`/courses/${course.id}`, server);
    await user.click(await screen.findByRole('button', { name: 'Add unit' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add unit' }));
    expect(screen.getByText('Enter a title.')).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('opens a linked board from the outline', async () => {
    const user = userEvent.setup();
    const server = createFakeCurriculumServer();
    const course = server.seed.course('Algebra');
    const unit = server.seed.unit(course.id, 'Numbers');
    const board = server.seed.board('Integers board');
    server.seed.lesson(unit.id, 'Integers', { boardId: board.id });
    renderAt(`/courses/${course.id}`, server);
    await user.click(await screen.findByRole('link', { name: 'Open board for Integers' }));
    expect(screen.getByTestId('location')).toHaveTextContent(`/boards/${board.id}`);
  });

  it('says when the course does not exist', async () => {
    renderAt('/courses/missing', createFakeCurriculumServer());
    expect(await screen.findByText('Course not found')).toBeInTheDocument();
  });
});
