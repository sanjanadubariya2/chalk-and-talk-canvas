import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * plugin-api.md §1.6 (binding): untrusted content never reaches an HTML sink. The package has no
 * HTML sinks; its widgets (src/widgets) render React elements and text only. This scan keeps it
 * that way unless a reviewed change updates the list.
 */
const SINKS = [
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'document.write',
  'dangerouslySetInnerHTML',
  'srcdoc',
  'createContextualFragment',
  'DOMParser',
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('no HTML sinks (plugin-api.md §1.6)', () => {
  const files = sources(import.meta.dirname);

  it('scans the package sources', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(SINKS)('no source uses %s', (sink) => {
    const offenders = files.filter((f) => readFileSync(f, 'utf8').includes(sink));
    expect(offenders).toEqual([]);
  });
});
