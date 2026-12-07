import { renderHook, waitFor, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import {
  curriculumKeys,
  useCourseOutline,
  useCourses,
  useCreateCourse,
  useCurriculumAvailability,
  useReorderUnits,
  type CourseOutline,
} from '../../index';
import { createFakeCurriculumServer, type FakeCurriculumServer } from './fakeServer';
import { CurriculumProviders } from './providers';
import { testQueryClient } from './queryClient';

function setup(server: FakeCurriculumServer) {
  const queryClient = testQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CurriculumProviders server={server} queryClient={queryClient}>
      {children}
    </CurriculumProviders>
  );
  return { queryClient, wrapper };
}

describe('curriculum query hooks', () => {
  it('reports whether the server offers curriculum', async () => {
    const on = setup(createFakeCurriculumServer());
    const a = renderHook(() => useCurriculumAvailability(), { wrapper: on.wrapper });
    expect(a.result.current).toBe('checking');
    await waitFor(() => expect(a.result.current).toBe('available'));

    const off = setup(createFakeCurriculumServer({ curriculum: false }));
    const b = renderHook(() => useCurriculumAvailability(), { wrapper: off.wrapper });
    await waitFor(() => expect(b.result.current).toBe('unavailable'));
  });

  it('lists courses under a curriculum key and refreshes after creating one', async () => {
    const server = createFakeCurriculumServer();
    server.seed.course('Algebra');
    const { wrapper, queryClient } = setup(server);
    const { result } = renderHook(() => ({ list: useCourses(0), create: useCreateCourse() }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.list.data?.items).toHaveLength(1));
    expect(queryClient.getQueryData(curriculumKeys.coursePage(0, 20))).toBeDefined();

    await act(() =>
      result.current.create.mutateAsync({
        title: 'Geometry',
        description: '',
        subject: 'Mathematics',
        gradeLevel: null,
      }),
    );
    await waitFor(() =>
      expect(result.current.list.data?.items.map((c) => c.title)).toEqual(['Geometry', 'Algebra']),
    );
    const post = server.writes()[0];
    expect(post).toMatchObject({ method: 'POST', path: '/courses' });
    expect(post?.body).toEqual({
      title: 'Geometry',
      description: '',
      subject: 'Mathematics',
      gradeLevel: null,
    });
  });

  it('rejects a response the contract does not describe', async () => {
    const server = createFakeCurriculumServer();
    const course = server.seed.course('Algebra');
    server.fetch = (async () =>
      new Response(JSON.stringify({ id: course.id }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const { wrapper } = setup(server);
    const { result } = renderHook(() => useCourseOutline(course.id), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  });

  it('reorders optimistically and keeps the order the server accepted', async () => {
    const server = createFakeCurriculumServer();
    const course = server.seed.course('Algebra');
    const [u1, u2] = [server.seed.unit(course.id, 'One'), server.seed.unit(course.id, 'Two')];
    const { wrapper, queryClient } = setup(server);
    const { result } = renderHook(
      () => ({ outline: useCourseOutline(course.id), reorder: useReorderUnits(course.id) }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.outline.data?.units).toHaveLength(2));

    const release = server.hold('PUT', /\/units\/order$/);
    act(() => result.current.reorder.mutate([u2.id, u1.id]));
    const cached = () =>
      queryClient
        .getQueryData<CourseOutline>(curriculumKeys.outline(course.id))
        ?.units.map((u) => u.title);
    await waitFor(() => expect(cached()).toEqual(['Two', 'One']));
    release();
    await waitFor(() => expect(result.current.reorder.isSuccess).toBe(true));
    await waitFor(() => expect(server.unitTitles(course.id)).toEqual(['Two', 'One']));
    expect(cached()).toEqual(['Two', 'One']);
  });

  it('rolls the order back when the server refuses it', async () => {
    const server = createFakeCurriculumServer();
    const course = server.seed.course('Algebra');
    const [u1, u2] = [server.seed.unit(course.id, 'One'), server.seed.unit(course.id, 'Two')];
    const { wrapper, queryClient } = setup(server);
    const { result } = renderHook(
      () => ({ outline: useCourseOutline(course.id), reorder: useReorderUnits(course.id) }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.outline.data?.units).toHaveLength(2));

    server.failNext('PUT', /\/units\/order$/, 409, 'CONFLICT');
    act(() => result.current.reorder.mutate([u2.id, u1.id]));
    await waitFor(() => expect(result.current.reorder.isError).toBe(true));
    expect(
      queryClient
        .getQueryData<CourseOutline>(curriculumKeys.outline(course.id))
        ?.units.map((u) => u.title),
    ).toEqual(['One', 'Two']);
    expect(server.unitTitles(course.id)).toEqual(['One', 'Two']);
  });
});
