/**
 * TEST ONLY. An in-memory stand-in for the curriculum endpoints (API contract §7), injected as the
 * `fetch` of a real `@cat/api-client` client, so requests go through the real client (CSRF
 * header, problem+json parsing). Never import this from production code.
 */
import { vi } from 'vitest';

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
}

interface StoredCourse {
  id: string;
  title: string;
  description: string;
  subject: string | null;
  gradeLevel: string | null;
  createdAt: string;
  updatedAt: string;
}
interface StoredUnit {
  id: string;
  courseId: string;
  title: string;
}
interface StoredLesson {
  id: string;
  unitId: string;
  title: string;
  objectives: string;
  notes: string;
  durationMinutes: number | null;
  boardId: string | null;
}
interface StoredBoard {
  id: string;
  title: string;
}

export interface FakeServerOptions {
  curriculum?: boolean;
}

const NOW = '2026-12-07T09:00:00Z';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const noContent = () => new Response(null, { status: 204 });
const problem = (status: number, code: string, detail: string) =>
  new Response(JSON.stringify({ status, code, title: code, detail }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

export function createFakeCurriculumServer(options: FakeServerOptions = {}) {
  let seq = 0;
  const newId = (prefix: string) =>
    `${prefix}-${String(++seq).padStart(4, '0')}-0000-4000-8000-000000000000`;
  const courses: StoredCourse[] = [];
  // Arrays keep server order; positions are the index within the parent.
  const units: StoredUnit[] = [];
  const lessons: StoredLesson[] = [];
  const boards: StoredBoard[] = [];
  const requests: RecordedRequest[] = [];
  const failures: { method: string; pattern: RegExp; status: number; code: string }[] = [];
  /** Requests matching these wait until released, to observe optimistic state. */
  const holds: { method: string; pattern: RegExp; release: Promise<void> }[] = [];

  const unitsOf = (courseId: string) => units.filter((u) => u.courseId === courseId);
  const lessonsOf = (unitId: string) => lessons.filter((l) => l.unitId === unitId);
  const summary = (lesson: StoredLesson) => ({
    id: lesson.id,
    title: lesson.title,
    position: lessonsOf(lesson.unitId).indexOf(lesson),
    boardId: lesson.boardId,
    durationMinutes: lesson.durationMinutes,
  });
  const unitDto = (unit: StoredUnit) => ({
    id: unit.id,
    courseId: unit.courseId,
    title: unit.title,
    position: unitsOf(unit.courseId).indexOf(unit),
    lessons: lessonsOf(unit.id).map(summary),
  });
  const courseDto = (course: StoredCourse) => ({
    ...course,
    unitCount: unitsOf(course.id).length,
  });
  const lessonDto = (lesson: StoredLesson) => ({
    ...summary(lesson),
    unitId: lesson.unitId,
    objectives: lesson.objectives,
    notes: lesson.notes,
    resources: [] as unknown[],
  });

  /** Reorders `all` so the items of one parent follow `ids`; 400 unless `ids` is exactly them. */
  function reorder<T extends { id: string }>(all: T[], mine: T[], ids: unknown): Response | null {
    if (
      !Array.isArray(ids) ||
      ids.length !== mine.length ||
      new Set(ids).size !== ids.length ||
      !mine.every((item) => ids.includes(item.id))
    ) {
      return problem(400, 'VALIDATION_FAILED', 'The list must contain exactly the items.');
    }
    const ordered = ids.map((id) => mine.find((item) => item.id === id) as T);
    const slots = mine.map((item) => all.indexOf(item)).sort((a, b) => a - b);
    slots.forEach((slot, index) => {
      all[slot] = ordered[index] as T;
    });
    return null;
  }

  async function route(method: string, path: string, body: Record<string, unknown>) {
    const url = new URL(path, 'http://fake.test');
    const p = url.pathname;
    let m: RegExpMatchArray | null;

    if (method === 'GET' && p === '/system/capabilities') {
      return json({
        canvasSchemaVersion: 1,
        features: {
          ai: false,
          curriculum: options.curriculum ?? true,
          curriculumSearch: false,
          pdfImport: false,
          revisions: false,
          sharing: false,
        },
        limits: { maxDocumentBytes: 5_000_000, maxImageBytes: 1, maxPdfBytes: 1 },
      });
    }
    if (p === '/courses' && method === 'GET') {
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('size') ?? 20);
      const items = courses.slice(page * size, page * size + size).map(courseDto);
      return json({ items, page, size, totalItems: courses.length });
    }
    if (p === '/courses' && method === 'POST') {
      const course: StoredCourse = {
        id: newId('c'),
        title: String(body['title']),
        description: String(body['description'] ?? ''),
        subject: (body['subject'] as string | null) ?? null,
        gradeLevel: (body['gradeLevel'] as string | null) ?? null,
        createdAt: NOW,
        updatedAt: NOW,
      };
      courses.unshift(course);
      return json(courseDto(course), 201);
    }
    if ((m = /^\/courses\/([^/]+)$/.exec(p))) {
      const course = courses.find((c) => c.id === m?.[1]);
      if (!course) return problem(404, 'NOT_FOUND', 'Not found');
      if (method === 'PATCH') {
        Object.assign(course, body);
        return json(courseDto(course));
      }
      if (method === 'DELETE') {
        courses.splice(courses.indexOf(course), 1);
        return noContent();
      }
      return json(courseDto(course));
    }
    if ((m = /^\/courses\/([^/]+)\/outline$/.exec(p))) {
      const course = courses.find((c) => c.id === m?.[1]);
      if (!course) return problem(404, 'NOT_FOUND', 'Not found');
      return json({ ...courseDto(course), units: unitsOf(course.id).map(unitDto) });
    }
    if ((m = /^\/courses\/([^/]+)\/units$/.exec(p)) && method === 'POST') {
      const unit = { id: newId('u'), courseId: m[1] ?? '', title: String(body['title']) };
      units.push(unit);
      return json(unitDto(unit), 201);
    }
    if ((m = /^\/courses\/([^/]+)\/units\/order$/.exec(p)) && method === 'PUT') {
      return reorder(units, unitsOf(m[1] ?? ''), body['unitIds']) ?? noContent();
    }
    if ((m = /^\/units\/([^/]+)$/.exec(p))) {
      const unit = units.find((u) => u.id === m?.[1]);
      if (!unit) return problem(404, 'NOT_FOUND', 'Not found');
      if (method === 'DELETE') {
        units.splice(units.indexOf(unit), 1);
        return noContent();
      }
      unit.title = String(body['title']);
      return json(unitDto(unit));
    }
    if ((m = /^\/units\/([^/]+)\/lessons$/.exec(p)) && method === 'POST') {
      const lesson: StoredLesson = {
        id: newId('l'),
        unitId: m[1] ?? '',
        title: String(body['title']),
        objectives: '',
        notes: '',
        durationMinutes: null,
        boardId: null,
      };
      lessons.push(lesson);
      return json(summary(lesson), 201);
    }
    if ((m = /^\/units\/([^/]+)\/lessons\/order$/.exec(p)) && method === 'PUT') {
      return reorder(lessons, lessonsOf(m[1] ?? ''), body['lessonIds']) ?? noContent();
    }
    if ((m = /^\/lessons\/([^/]+)$/.exec(p))) {
      const lesson = lessons.find((l) => l.id === m?.[1]);
      if (!lesson) return problem(404, 'NOT_FOUND', 'Not found');
      if (method === 'DELETE') {
        lessons.splice(lessons.indexOf(lesson), 1);
        return noContent();
      }
      if (method === 'PATCH') Object.assign(lesson, body);
      return json(lessonDto(lesson));
    }
    if ((m = /^\/lessons\/([^/]+)\/board$/.exec(p))) {
      const lesson = lessons.find((l) => l.id === m?.[1]);
      if (!lesson) return problem(404, 'NOT_FOUND', 'Not found');
      if (method === 'POST') {
        const board = { id: newId('b'), title: lesson.title };
        boards.push(board);
        lesson.boardId = board.id;
        return json({ ...board, pageCount: 1 }, 201);
      }
      lesson.boardId = (body['boardId'] as string | null) ?? null;
      return noContent();
    }
    if (p === '/boards' && method === 'GET') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const items = boards.filter((b) => b.title.toLowerCase().includes(q));
      return json({ items, page: 0, size: 20, totalItems: items.length });
    }
    return problem(404, 'NOT_FOUND', `No fake route for ${method} ${p}`);
  }

  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = String(input).replace(/^\/api\/v1/, '');
    const body: Record<string, unknown> =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    requests.push({ method, path, body: typeof init?.body === 'string' ? body : undefined });
    const hold = holds.find((h) => h.method === method && h.pattern.test(path));
    if (hold) await hold.release;
    const failure = failures.findIndex((f) => f.method === method && f.pattern.test(path));
    if (failure >= 0) {
      const [f] = failures.splice(failure, 1);
      if (f) return problem(f.status, f.code, 'Refused by the test server');
    }
    return route(method, path, body);
  });

  return {
    fetch: fetch as unknown as typeof globalThis.fetch,
    requests,
    /** Writes requests only (what the UI changed). */
    writes: () => requests.filter((r) => r.method !== 'GET'),
    /** The next matching request fails once with this status and code. */
    failNext(method: string, pattern: RegExp, status = 400, code = 'VALIDATION_FAILED') {
      failures.push({ method, pattern, status, code });
    },
    /** Matching requests wait until the returned function is called. */
    hold(method: string, pattern: RegExp): () => void {
      let release: () => void = () => undefined;
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      holds.push({ method, pattern, release: promise });
      return () => {
        holds.splice(
          holds.findIndex((h) => h.release === promise),
          1,
        );
        release();
      };
    },
    seed: {
      course(title: string, extra: Partial<StoredCourse> = {}) {
        const course: StoredCourse = {
          id: newId('c'),
          title,
          description: '',
          subject: null,
          gradeLevel: null,
          createdAt: NOW,
          updatedAt: NOW,
          ...extra,
        };
        courses.push(course);
        return course;
      },
      unit(courseId: string, title: string) {
        const unit = { id: newId('u'), courseId, title };
        units.push(unit);
        return unit;
      },
      lesson(unitId: string, title: string, extra: Partial<StoredLesson> = {}) {
        const lesson: StoredLesson = {
          id: newId('l'),
          unitId,
          title,
          objectives: '',
          notes: '',
          durationMinutes: null,
          boardId: null,
          ...extra,
        };
        lessons.push(lesson);
        return lesson;
      },
      board(title: string) {
        const board = { id: newId('b'), title };
        boards.push(board);
        return board;
      },
    },
    unitTitles: (courseId: string) => unitsOf(courseId).map((u) => u.title),
    lessonTitles: (unitId: string) => lessonsOf(unitId).map((l) => l.title),
  };
}

export type FakeCurriculumServer = ReturnType<typeof createFakeCurriculumServer>;
