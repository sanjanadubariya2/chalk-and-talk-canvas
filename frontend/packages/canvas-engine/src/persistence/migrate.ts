import { CANVAS_SCHEMA_VERSION } from '@cat/contracts';
import type { CanvasDocument } from '../model/types';
import { formatIssues, validateDocument } from '../model/validate';
import { PersistenceError } from './types';

/**
 * One schema step, `from` → `from + 1` (schema §1.4, §6). Migrations are pure: they get a
 * private copy of the document and return the next version.
 *
 * The canonical chain belongs in `@cat/contracts/src/canvas/migrations/` (schema §6). v1 is the
 * only version so far, so the chain is empty; the engine takes it as an option until then.
 */
export interface DocumentMigration {
  readonly from: number;
  migrate(doc: Record<string, unknown>): Record<string, unknown>;
}

export interface MigrationOutcome {
  readonly doc: CanvasDocument;
  /** The version the input was at, when it was older than the current one; otherwise null. */
  readonly migratedFrom: number | null;
}

/**
 * Runs the migration chain from the document's `schemaVersion` to `target`, without validating
 * the result. The input is never mutated.
 */
export function runMigrations(
  raw: unknown,
  migrations: readonly DocumentMigration[],
  target: number,
): { doc: Record<string, unknown>; migratedFrom: number | null } {
  const byFrom = new Map<number, DocumentMigration>();
  for (const m of migrations) {
    if (byFrom.has(m.from)) throw new Error(`Duplicate document migration from v${m.from}`);
    byFrom.set(m.from, m);
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
    throw new PersistenceError('invalid', 'The canvas document is not an object');
  const start = (raw as { schemaVersion?: unknown }).schemaVersion;
  if (typeof start !== 'number' || !Number.isInteger(start) || start < 1)
    throw new PersistenceError('invalid', 'The canvas document has no valid schemaVersion');
  if (start > target)
    throw new PersistenceError(
      'schema-version',
      `The canvas document is schemaVersion ${start}; this app supports up to ${target}`,
    );
  if (start === target) return { doc: raw as Record<string, unknown>, migratedFrom: null };

  let doc = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  for (let v = start; v < target; v++) {
    const step = byFrom.get(v);
    if (!step)
      throw new PersistenceError('schema-version', `No canvas document migration from v${v}`);
    doc = step.migrate(doc);
    if (doc.schemaVersion !== v + 1)
      throw new PersistenceError(
        'schema-version',
        `The migration from v${v} produced schemaVersion ${String(doc.schemaVersion)}, not ${v + 1}`,
      );
  }
  return { doc, migratedFrom: start };
}

/**
 * Migrates a loaded document to the current schema version and validates it. Throws a
 * `PersistenceError` (`schema-version` or `invalid`) rather than returning a document the
 * engine cannot edit safely.
 */
export function migrateDocument(
  raw: unknown,
  migrations: readonly DocumentMigration[] = [],
): MigrationOutcome {
  const { doc, migratedFrom } = runMigrations(raw, migrations, CANVAS_SCHEMA_VERSION);
  const candidate = doc as unknown as CanvasDocument;
  const result = validateDocument(candidate);
  if (!result.ok)
    throw new PersistenceError(
      'invalid',
      `The canvas document is invalid:\n${formatIssues(result.issues)}`,
    );
  return { doc: candidate, migratedFrom };
}
