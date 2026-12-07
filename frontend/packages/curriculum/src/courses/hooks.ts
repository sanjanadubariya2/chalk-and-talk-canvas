/**
 * TanStack Query hooks for the curriculum module (A5-T1). Server data lives only in the query
 * cache under `['curriculum', ...]` keys; nothing is copied into Zustand (CLAUDE.md §4).
 * Reordering is optimistic and rolls back when the server refuses it.
 */
import {
  apiClient,
  capabilitiesQueryKey,
  fetchCapabilities,
  queryKey,
  type ApiClient,
} from '@cat/api-client';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import * as api from './api';
import { withLessonOrder, withUnitOrder } from './order';
import type { CourseInput, CourseOutline, Lesson, LessonPatch } from './types';

/** The API client the curriculum module uses. The app's default; tests provide a scripted one. */
export const CurriculumApiContext = createContext<ApiClient>(apiClient);
export const useCurriculumApi = (): ApiClient => useContext(CurriculumApiContext);

export const curriculumKeys = {
  all: ['curriculum'] as const,
  courses: () => queryKey('curriculum', 'courses'),
  coursePage: (page: number, size: number) => queryKey('curriculum', 'courses', { page, size }),
  outlines: () => queryKey('curriculum', 'course-outline'),
  outline: (courseId: string) => queryKey('curriculum', 'course-outline', courseId),
  lessons: () => queryKey('curriculum', 'lesson'),
  lesson: (lessonId: string) => queryKey('curriculum', 'lesson', lessonId),
  boardSearch: (q: string) => queryKey('curriculum', 'board-search', q),
};

export const COURSE_PAGE_SIZE = 20;
export const BOARD_SEARCH_SIZE = 20;

// ------------------------------------------------------------------ availability

export type CurriculumAvailability = 'checking' | 'available' | 'unavailable' | 'unreachable';

/**
 * Whether the server offers the curriculum module (`capabilities.features.curriculum`). Shares the
 * shell's capabilities query. Until the shell has a `curriculum` feature flag (CR-A5-9), the
 * module gates its own routes with this.
 */
export function useCurriculumAvailability(): CurriculumAvailability {
  const client = useCurriculumApi();
  const query = useQuery({
    queryKey: capabilitiesQueryKey,
    queryFn: ({ signal }) => fetchCapabilities(client, signal),
    staleTime: Infinity,
  });
  if (query.status === 'pending') return 'checking';
  if (query.status === 'error') return 'unreachable';
  return query.data.features.curriculum ? 'available' : 'unavailable';
}

// ------------------------------------------------------------------ queries

export function useCourses(page: number, size = COURSE_PAGE_SIZE) {
  const client = useCurriculumApi();
  return useQuery({
    queryKey: curriculumKeys.coursePage(page, size),
    queryFn: ({ signal }) => api.listCourses(client, page, size, signal),
  });
}

export function useCourseOutline(courseId: string) {
  const client = useCurriculumApi();
  return useQuery({
    queryKey: curriculumKeys.outline(courseId),
    queryFn: ({ signal }) => api.getCourseOutline(client, courseId, signal),
  });
}

export function useLesson(lessonId: string) {
  const client = useCurriculumApi();
  return useQuery({
    queryKey: curriculumKeys.lesson(lessonId),
    queryFn: ({ signal }) => api.getLesson(client, lessonId, signal),
  });
}

/** Boards to choose from when linking one to a lesson. Only runs while `enabled`. */
export function useBoardSearch(q: string, enabled: boolean) {
  const client = useCurriculumApi();
  return useQuery({
    queryKey: curriculumKeys.boardSearch(q),
    queryFn: ({ signal }) => api.searchBoards(client, q, BOARD_SEARCH_SIZE, signal),
    enabled,
  });
}

// ------------------------------------------------------------------ courses

export function useCreateCourse() {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CourseInput) => api.createCourse(client, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: curriculumKeys.courses() }),
  });
}

export function useUpdateCourse(courseId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<CourseInput>) => api.updateCourse(client, courseId, patch),
    onSuccess: (course) => {
      qc.setQueryData<CourseOutline>(curriculumKeys.outline(courseId), (old) =>
        old ? { ...old, ...course, units: old.units } : old,
      );
      void qc.invalidateQueries({ queryKey: curriculumKeys.courses() });
    },
  });
}

export function useDeleteCourse() {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (courseId: string) => api.deleteCourse(client, courseId),
    onSuccess: (_void, courseId) => {
      qc.removeQueries({ queryKey: curriculumKeys.outline(courseId) });
      void qc.invalidateQueries({ queryKey: curriculumKeys.courses() });
    },
  });
}

// ------------------------------------------------------------------ outline edits

const refreshOutline = (qc: QueryClient, courseId: string) =>
  qc.invalidateQueries({ queryKey: curriculumKeys.outline(courseId) });

export function useCreateUnit(courseId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title: string) => api.createUnit(client, courseId, title),
    onSuccess: () => {
      void refreshOutline(qc, courseId);
      void qc.invalidateQueries({ queryKey: curriculumKeys.courses() });
    },
  });
}

export function useRenameUnit(courseId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ unitId, title }: { unitId: string; title: string }) =>
      api.renameUnit(client, unitId, title),
    onSuccess: () => refreshOutline(qc, courseId),
  });
}

export function useDeleteUnit(courseId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (unitId: string) => api.deleteUnit(client, unitId),
    onSuccess: () => {
      void refreshOutline(qc, courseId);
      void qc.invalidateQueries({ queryKey: curriculumKeys.courses() });
    },
  });
}

export function useCreateLesson(courseId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ unitId, title }: { unitId: string; title: string }) =>
      api.createLesson(client, unitId, title),
    onSuccess: () => refreshOutline(qc, courseId),
  });
}

export function useDeleteLesson(courseId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lessonId: string) => api.deleteLesson(client, lessonId),
    onSuccess: (_void, lessonId) => {
      qc.removeQueries({ queryKey: curriculumKeys.lesson(lessonId) });
      void refreshOutline(qc, courseId);
    },
  });
}

/**
 * Optimistic outline change: cancels in-flight outline fetches, applies `change` to the cache,
 * and restores the snapshot if the server refuses. The outline is refetched either way, once the
 * last of several quick moves has settled.
 */
function useOptimisticOutline<V>(
  courseId: string,
  mutationFn: (variables: V) => Promise<void>,
  change: (outline: CourseOutline, variables: V) => CourseOutline,
) {
  const qc = useQueryClient();
  const key = curriculumKeys.outline(courseId);
  const mutationKey = queryKey('curriculum', 'reorder', courseId);
  return useMutation({
    mutationKey,
    mutationFn,
    onMutate: async (variables: V) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<CourseOutline>(key);
      if (previous) qc.setQueryData<CourseOutline>(key, change(previous, variables));
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    // Moves can follow each other faster than the server answers. Refetch only after the last
    // one, so an early refetch does not undo the optimistic order of a move still in flight.
    onSettled: () =>
      qc.isMutating({ mutationKey }) === 1 ? qc.invalidateQueries({ queryKey: key }) : undefined,
  });
}

export function useReorderUnits(courseId: string) {
  const client = useCurriculumApi();
  return useOptimisticOutline(
    courseId,
    (unitIds: readonly string[]) => api.reorderUnits(client, courseId, unitIds),
    (outline, unitIds) => withUnitOrder(outline, unitIds),
  );
}

export function useReorderLessons(courseId: string) {
  const client = useCurriculumApi();
  return useOptimisticOutline(
    courseId,
    ({ unitId, lessonIds }: { unitId: string; lessonIds: readonly string[] }) =>
      api.reorderLessons(client, unitId, lessonIds),
    (outline, { unitId, lessonIds }) => withLessonOrder(outline, unitId, lessonIds),
  );
}

// ------------------------------------------------------------------ lessons

const refreshLesson = (qc: QueryClient, lessonId: string) => {
  void qc.invalidateQueries({ queryKey: curriculumKeys.lesson(lessonId) });
  // Titles, durations and board links also show in course outlines.
  void qc.invalidateQueries({ queryKey: curriculumKeys.outlines() });
};

export function useUpdateLesson(lessonId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: LessonPatch) => api.updateLesson(client, lessonId, patch),
    onSuccess: (lesson: Lesson) => {
      qc.setQueryData(curriculumKeys.lesson(lessonId), lesson);
      void qc.invalidateQueries({ queryKey: curriculumKeys.outlines() });
    },
  });
}

export function useCreateLessonBoard(lessonId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.createLessonBoard(client, lessonId),
    onSuccess: () => refreshLesson(qc, lessonId),
  });
}

export function useLinkLessonBoard(lessonId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (boardId: string | null) => api.linkLessonBoard(client, lessonId, boardId),
    onSuccess: () => refreshLesson(qc, lessonId),
  });
}

export function useDeleteLessonResource(lessonId: string) {
  const client = useCurriculumApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (resourceId: string) => api.deleteLessonResource(client, lessonId, resourceId),
    onSuccess: () => refreshLesson(qc, lessonId),
  });
}
