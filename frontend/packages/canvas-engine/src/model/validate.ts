import { ElementSchema, PageSchema, parseCanvasDocument } from '@cat/contracts';
import { LIMITS, type CanvasDocument, type Element, type Page } from './types';

/**
 * Engine-facing validation, delegating to the canonical `@cat/contracts` schema (AR-T2): Zod
 * structural rules plus `canvasInvariantIssues` (schema §5). The engine adds only the client-side
 * serialised-size guard (invariant 6, which the backend also enforces with 413).
 *
 * Issues carry a JSON-pointer-like `path` (`/elements/<id>/x`) and a readable message.
 * `checkInvariants` in the command layer uses `validateElement` and `validatePage` per change, so
 * per-command cost stays proportional to the change, not the document.
 */
export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult = { ok: true } | { ok: false; issues: ValidationIssue[] };

/** Zod/contract paths → JSON pointer. Contract invariant paths are dotted (`elements.<id>.x`). */
function pointer(path: readonly PropertyKey[] | string): string {
  const parts = typeof path === 'string' ? (path === '' ? [] : path.split('.')) : path;
  return parts.map((p) => `/${String(p)}`).join('');
}

function zodIssues(
  result:
    | { success: true }
    | {
        success: false;
        error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
      },
): ValidationIssue[] {
  return result.success
    ? []
    : result.error.issues.map((i) => ({ path: pointer(i.path), message: i.message }));
}

export function validateDocument(doc: CanvasDocument): ValidationResult {
  const parsed = parseCanvasDocument(doc);
  const issues: ValidationIssue[] = parsed.success
    ? []
    : parsed.issues.map((i) => ({ path: pointer(i.path), message: i.message }));
  const bytes = documentByteLength(doc);
  if (bytes > LIMITS.maxDocumentBytes) {
    issues.push({
      path: '',
      message: `serialised document is ${bytes} bytes; the limit is ${LIMITS.maxDocumentBytes}`,
    });
  }
  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}

/** Page fields (schema §3). */
export function validatePage(page: Page): ValidationIssue[] {
  return zodIssues(PageSchema.safeParse(page));
}

/** Element-level rules (schema §4, §5.5). Used on load and by every command. */
export function validateElement(el: Element): ValidationIssue[] {
  return zodIssues(ElementSchema.safeParse(el));
}

export function formatIssues(issues: readonly ValidationIssue[]): string {
  return issues.map((i) => `${i.path || '/'}: ${i.message}`).join('\n');
}

/** Serialised size of `doc` in UTF-8 bytes, as invariant 6 measures it. */
export function documentByteLength(doc: CanvasDocument): number {
  return utf8Length(JSON.stringify(doc));
}

/** UTF-8 byte length without `TextEncoder` (the core has no DOM lib). Lone surrogates count as 3. */
function utf8Length(s: string): number {
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}
