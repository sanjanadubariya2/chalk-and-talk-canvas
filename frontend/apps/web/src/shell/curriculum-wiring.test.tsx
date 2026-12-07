import { curriculumRoutes } from '@cat/curriculum';
import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { jsonResponse, problemResponse, renderApp, withFeatures } from '../test/render-app';
import { CURRICULUM_ROUTES } from './curriculum-routes';

afterEach(() => localStorage.clear());

/** The curriculum API as far as the courses list needs it: one empty page. */
const coursesBackend = (path: string, method: string) =>
  method === 'GET' && path.startsWith('/courses?')
    ? jsonResponse({ items: [], page: 0, size: 20, totalItems: 0 })
    : problemResponse(404, { code: 'NOT_FOUND' });

describe('curriculum routes and navigation (CR-A5-9, CR-A5-10)', () => {
  it('hides Courses and says the routes are off while the server reports curriculum: false', async () => {
    const { router } = renderApp({ path: '/boards' });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Boards' })).toBeVisible();
    expect(within(nav).queryByRole('link', { name: 'Courses' })).toBeNull();

    await router.navigate('/courses');
    expect(await screen.findByText('This feature is turned off on this server.')).toBeVisible();
    expect(screen.queryByRole('heading', { level: 1, name: 'Courses' })).toBeNull();
  });

  it('shows Courses and the courses page, through the shell’s API client, when curriculum is on', async () => {
    const { backend } = renderApp({
      path: '/boards',
      capabilities: withFeatures({ curriculum: true }),
      other: coursesBackend,
    });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const courses = await within(nav).findByRole('link', { name: 'Courses' });
    expect(courses).toHaveAttribute('href', '/courses');

    await userEvent.setup().click(courses);
    expect(await screen.findByRole('heading', { level: 1, name: 'Courses' })).toBeVisible();
    expect(await screen.findByText('No courses yet')).toBeVisible();
    expect(backend.state.calls).toContainEqual(expect.stringMatching(/^GET \/courses\?/));
  });

  it('keeps the curriculum routes behind sign-in', async () => {
    const { router } = renderApp({
      path: '/lessons/7',
      session: null,
      capabilities: withFeatures({ curriculum: true }),
    });
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(router.state.location.pathname).toBe('/login');
  });

  it('registers the same routes as @cat/curriculum, with lazy pages behind the flag', () => {
    const shape = ({ id, path, requiresAuth }: (typeof curriculumRoutes)[number]) => ({
      id,
      path,
      requiresAuth,
    });
    expect(CURRICULUM_ROUTES.map(shape)).toEqual(curriculumRoutes.map(shape));
    expect(CURRICULUM_ROUTES.every((r) => r.featureFlag === 'curriculum')).toBe(true);
  });
});
