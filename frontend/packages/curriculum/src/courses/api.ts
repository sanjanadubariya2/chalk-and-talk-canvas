/**
 * Curriculum endpoints (API contract §7) over `@cat/api-client`. Every function takes the
 * `ApiClient`, so the app passes its client and tests pass one with a scripted `fetch`.
 * Responses are checked against the contract; anything else is `UNEXPECTED_RESPONSE`.
 */
import { ApiError, type ApiClient, type ApiRequestInit } from '@cat/api-client';
import type { z } from 'zod';
import {
  boardRefSchema,
  courseOutlineSchema,
  courseSchema,
  lessonSchema,
  pageSchema,
  unitSchema,
  lessonSummarySchema,
  type BoardRef,
  type Course,
  type CourseInput,
  type CourseOutline,
  type Lesson,
  type LessonPatch,
  type LessonSummary,
  type Page,
  type Unit,
} from './types';

const enc = encodeURIComponent;

async function call<S extends z.ZodType>(
  client: ApiClient,
  schema: S,
  path: string,
  init: ApiRequestInit = {},
): Promise<z.infer<S>> {
  const body = await client.fetch<unknown>(path, init);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError({
      status: 200,
      code: 'UNEXPECTED_RESPONSE',
      method: (init.method ?? 'GET').toUpperCase(),
      path,
      cause: parsed.error,
    });
  }
  return parsed.data;
}

async function send(client: ApiClient, path: string, init: ApiRequestInit): Promise<void> {
  await client.fetch<unknown>(path, init);
}

export const listCourses = (
  client: ApiClient,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<Page<Course>> =>
  call(client, pageSchema(courseSchema), `/courses?page=${page}&size=${size}`, {
    ...(signal ? { signal } : {}),
  });

export const createCourse = (client: ApiClient, input: CourseInput): Promise<Course> =>
  call(client, courseSchema, '/courses', { method: 'POST', json: input });

export const updateCourse = (
  client: ApiClient,
  courseId: string,
  patch: Partial<CourseInput>,
): Promise<Course> =>
  call(client, courseSchema, `/courses/${enc(courseId)}`, { method: 'PATCH', json: patch });

export const deleteCourse = (client: ApiClient, courseId: string): Promise<void> =>
  send(client, `/courses/${enc(courseId)}`, { method: 'DELETE' });

export const getCourseOutline = (
  client: ApiClient,
  courseId: string,
  signal?: AbortSignal,
): Promise<CourseOutline> =>
  call(client, courseOutlineSchema, `/courses/${enc(courseId)}/outline`, {
    ...(signal ? { signal } : {}),
  });

export const createUnit = (client: ApiClient, courseId: string, title: string): Promise<Unit> =>
  call(client, unitSchema, `/courses/${enc(courseId)}/units`, {
    method: 'POST',
    json: { title },
  });

export const renameUnit = (client: ApiClient, unitId: string, title: string): Promise<Unit> =>
  call(client, unitSchema, `/units/${enc(unitId)}`, { method: 'PATCH', json: { title } });

export const deleteUnit = (client: ApiClient, unitId: string): Promise<void> =>
  send(client, `/units/${enc(unitId)}`, { method: 'DELETE' });

/** The list must contain exactly the course's units (API §7). */
export const reorderUnits = (
  client: ApiClient,
  courseId: string,
  unitIds: readonly string[],
): Promise<void> =>
  send(client, `/courses/${enc(courseId)}/units/order`, { method: 'PUT', json: { unitIds } });

export const createLesson = (
  client: ApiClient,
  unitId: string,
  title: string,
): Promise<LessonSummary> =>
  call(client, lessonSummarySchema, `/units/${enc(unitId)}/lessons`, {
    method: 'POST',
    json: { title },
  });

export const getLesson = (
  client: ApiClient,
  lessonId: string,
  signal?: AbortSignal,
): Promise<Lesson> =>
  call(client, lessonSchema, `/lessons/${enc(lessonId)}`, { ...(signal ? { signal } : {}) });

export const updateLesson = (
  client: ApiClient,
  lessonId: string,
  patch: LessonPatch,
): Promise<Lesson> =>
  call(client, lessonSchema, `/lessons/${enc(lessonId)}`, { method: 'PATCH', json: patch });

export const deleteLesson = (client: ApiClient, lessonId: string): Promise<void> =>
  send(client, `/lessons/${enc(lessonId)}`, { method: 'DELETE' });

export const reorderLessons = (
  client: ApiClient,
  unitId: string,
  lessonIds: readonly string[],
): Promise<void> =>
  send(client, `/units/${enc(unitId)}/lessons/order`, { method: 'PUT', json: { lessonIds } });

/** Creates a board linked to the lesson (API §7). */
export const createLessonBoard = (client: ApiClient, lessonId: string): Promise<BoardRef> =>
  call(client, boardRefSchema, `/lessons/${enc(lessonId)}/board`, { method: 'POST' });

/** Links an existing board, or unlinks with `null`. */
export const linkLessonBoard = (
  client: ApiClient,
  lessonId: string,
  boardId: string | null,
): Promise<void> =>
  send(client, `/lessons/${enc(lessonId)}/board`, { method: 'PUT', json: { boardId } });

export const deleteLessonResource = (
  client: ApiClient,
  lessonId: string,
  resourceId: string,
): Promise<void> =>
  send(client, `/lessons/${enc(lessonId)}/resources/${enc(resourceId)}`, { method: 'DELETE' });

/** The caller's boards whose title contains `q` (API §4), for linking one to a lesson. */
export const searchBoards = (
  client: ApiClient,
  q: string,
  size: number,
  signal?: AbortSignal,
): Promise<Page<BoardRef>> =>
  call(
    client,
    pageSchema(boardRefSchema),
    `/boards?page=0&size=${size}${q ? `&q=${enc(q)}` : ''}`,
    { ...(signal ? { signal } : {}) },
  );
