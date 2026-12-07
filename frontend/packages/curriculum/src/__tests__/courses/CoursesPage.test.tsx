import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeCurriculumServer } from './fakeServer';
import { renderAt } from './renderAt';

describe('CoursesPage', () => {
  it('creates a course and opens its outline', async () => {
    const user = userEvent.setup();
    const server = createFakeCurriculumServer();
    renderAt('/courses', server);
    expect(await screen.findByText('No courses yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New course' }));
    const dialog = screen.getByRole('dialog', { name: 'New course' });
    await user.type(within(dialog).getByRole('textbox', { name: /Title/ }), '  Algebra  ');
    await user.type(within(dialog).getByRole('textbox', { name: /Subject/ }), 'Mathematics');
    await user.click(within(dialog).getByRole('button', { name: 'Create course' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Algebra' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/courses\/c-/);
    expect(server.writes()[0]?.body).toEqual({
      title: 'Algebra',
      description: '',
      subject: 'Mathematics',
      gradeLevel: null,
    });
  });

  it('caps the course fields at the API §7 limits', async () => {
    const user = userEvent.setup();
    renderAt('/courses', createFakeCurriculumServer());
    await user.click(await screen.findByRole('button', { name: 'New course' }));
    const dialog = screen.getByRole('dialog', { name: 'New course' });
    expect(within(dialog).getByRole('textbox', { name: /Title/ })).toHaveAttribute(
      'maxlength',
      '200',
    );
    expect(within(dialog).getByRole('textbox', { name: /Description/ })).toHaveAttribute(
      'maxlength',
      '10000',
    );
    expect(within(dialog).getByRole('textbox', { name: /Subject/ })).toHaveAttribute(
      'maxlength',
      '100',
    );
    expect(within(dialog).getByRole('textbox', { name: /Grade level/ })).toHaveAttribute(
      'maxlength',
      '50',
    );
  });

  it('deletes a course after confirmation', async () => {
    const user = userEvent.setup();
    const server = createFakeCurriculumServer();
    server.seed.course('Algebra');
    server.seed.course('Geometry');
    renderAt('/courses', server);
    await user.click(await screen.findByRole('button', { name: 'Delete Algebra' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Delete course?' })).getByRole('button', {
        name: 'Delete course',
      }),
    );
    expect(await screen.findByText('Deleted "Algebra"')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Courses' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Geometry']);
  });
});
