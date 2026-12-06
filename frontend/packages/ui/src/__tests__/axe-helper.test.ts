// @vitest-environment node
/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AXE_WCAG_TAGS } from '../testing/axe';

const workspaceRoot = path.resolve(
  path.dirname(fileURLToPath(new URL('../index.ts', import.meta.url))),
  '..',
  '..',
  '..',
);

describe('one axe helper for the workspace (CR-A4-1)', () => {
  it('the Playwright helper uses the same tags and the same axe-core version', () => {
    const e2eHelper = readFileSync(path.join(workspaceRoot, 'e2e/support/axe.ts'), 'utf8');
    const tags = /AXE_WCAG_TAGS = \[([^\]]+)\]/.exec(e2eHelper)?.[1];
    expect(tags?.split(',').map((t) => t.trim().replace(/'/g, ''))).toEqual([...AXE_WCAG_TAGS]);

    const version = (fromDir: string, pkg: string): string => {
      const req = createRequire(path.join(fromDir, 'package.json'));
      return (
        JSON.parse(readFileSync(req.resolve(`${pkg}/package.json`), 'utf8')) as {
          version: string;
        }
      ).version;
    };
    const uiAxe = version(path.join(workspaceRoot, 'packages/ui'), 'axe-core');
    // @axe-core/playwright does not export its package.json: resolve its entry, then walk up.
    let pwPackage = path.dirname(
      createRequire(path.join(workspaceRoot, 'e2e/package.json')).resolve('@axe-core/playwright'),
    );
    while (!existsSync(path.join(pwPackage, 'package.json'))) pwPackage = path.dirname(pwPackage);
    expect(version(pwPackage, 'axe-core')).toBe(uiAxe);
  });

  it('no production source imports @cat/ui/testing', () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      if (!existsSync(dir)) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', '__tests__', 'testing'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          if (readFileSync(full, 'utf8').includes('@cat/ui/testing')) offenders.push(full);
        }
      }
    };
    for (const group of ['apps', 'packages']) {
      for (const pkg of readdirSync(path.join(workspaceRoot, group))) {
        walk(path.join(workspaceRoot, group, pkg, 'src'));
      }
    }
    expect(offenders).toEqual([]);
  });
});
