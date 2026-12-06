// @vitest-environment node
//
// Lint boundary verification (A1-T1). Runs the real workspace ESLint config
// (eslint.config.js) against fixture sources placed, virtually, inside each package,
// and asserts which imports are rejected. Nothing is written to disk.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';
import { isReferenceImport } from './cat-boundaries.js';

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RULE = 'cat-boundaries/imports';

let eslint: ESLint;

// Loading the flat config and its plugins is slow on a cold start, so warm up once here
// rather than charging the first test for it.
beforeAll(async () => {
  eslint = new ESLint({ cwd: workspaceRoot });
  await eslint.lintText('export {};\n', {
    filePath: path.join(workspaceRoot, 'packages/ui/src/warmup.ts'),
  });
}, 60_000);

/** Lints `code` as if it were the file `relativePath` and returns the boundary-rule messages. */
async function boundaryErrors(relativePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, {
    filePath: path.join(workspaceRoot, relativePath),
    warnIgnored: true,
  });
  if (!result) throw new Error('ESLint returned no result');
  const fatal = result.messages.filter((m) => m.fatal);
  expect(fatal, 'fixture must parse').toEqual([]);
  return result.messages.filter((m) => m.ruleId === RULE && m.severity === 2).map((m) => m.message);
}

describe('deep imports', () => {
  it('rejects a deep import from @cat/canvas-engine/src/x', async () => {
    const errors = await boundaryErrors(
      'packages/teaching-tools/src/fixture.ts',
      "import { x } from '@cat/canvas-engine/src/x';\nexport const y = x;\n",
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Deep import '@cat\/canvas-engine\/src\/x' is forbidden/);
  });

  it('rejects deep imports even from the shell, and in re-exports and dynamic imports', async () => {
    const errors = await boundaryErrors(
      'apps/web/src/fixture.ts',
      [
        "export * from '@cat/ui/src/index';",
        "export { a } from '@cat/contracts/src/types';",
        "export const lazy = () => import('@cat/canvas-engine/src/view');",
      ].join('\n'),
    );
    expect(errors).toHaveLength(3);
    for (const message of errors) expect(message).toMatch(/^Deep import/);
  });

  it('allows subpaths a package declares in its exports', async () => {
    const errors = await boundaryErrors(
      'apps/web/src/fixture.ts',
      "import '@cat/ui/tailwind.css';\nimport { a } from '@cat/ui';\nexport { a };\n",
    );
    expect(errors).toEqual([]);
  });
});

describe('feature-to-feature imports', () => {
  const features = ['teaching-tools', 'curriculum', 'ai-assistant'] as const;

  for (const from of features) {
    for (const to of features.filter((f) => f !== from)) {
      it(`rejects @cat/${from} importing @cat/${to}`, async () => {
        const errors = await boundaryErrors(
          `packages/${from}/src/fixture.ts`,
          `import { thing } from '@cat/${to}';\nexport const y = thing;\n`,
        );
        expect(errors).toEqual([
          `Feature package '@cat/${from}' must not import feature package '@cat/${to}'. Features are composed by the shell (apps/web) through routes, slots or canvas plugins.`,
        ]);
      });
    }
  }

  it('allows a feature package to import its permitted dependencies', async () => {
    const errors = await boundaryErrors(
      'packages/curriculum/src/fixture.tsx',
      [
        "import { a } from '@cat/ui';",
        "import { b } from '@cat/api-client';",
        "import { c } from '@cat/contracts';",
        "import { d } from '@cat/canvas-engine';",
        'export const all = [a, b, c, d];',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
  });
});

describe('other module-boundaries §2 rules', () => {
  it.each([
    ['packages/ui/src/fixture.ts', '@cat/contracts'],
    ['packages/contracts/src/fixture.ts', '@cat/ui'],
    ['packages/api-client/src/fixture.ts', '@cat/ui'],
    ['packages/canvas-engine/src/fixture.ts', '@cat/api-client'],
    ['packages/canvas-engine/src/fixture.ts', '@cat/teaching-tools'],
  ])('rejects %s importing %s', async (file, target) => {
    const errors = await boundaryErrors(file, `import { x } from '${target}';\nexport { x };\n`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/may not import/);
  });

  it('allows the shell to import every package', async () => {
    const pkgs = [
      'ui',
      'api-client',
      'contracts',
      'canvas-engine',
      'teaching-tools',
      'curriculum',
      'ai-assistant',
    ];
    const code =
      pkgs.map((p, i) => `import * as m${i} from '@cat/${p}';`).join('\n') +
      `\nexport const all = [${pkgs.map((_, i) => `m${i}`).join(', ')}];\n`;
    expect(await boundaryErrors('apps/web/src/fixture.ts', code)).toEqual([]);
  });

  it('rejects relative imports that escape the package', async () => {
    const errors = await boundaryErrors(
      'packages/teaching-tools/src/tools/fixture.ts',
      "import { x } from '../../../curriculum/src/index';\nimport { y } from '../local';\nexport { x, y };\n",
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/leaves package '@cat\/teaching-tools'/);
  });
});

describe('Radix stays inside @cat/ui (ADR-011)', () => {
  async function radixErrors(relativePath: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, {
      filePath: path.join(workspaceRoot, relativePath),
      warnIgnored: true,
    });
    if (!result) throw new Error('ESLint returned no result');
    return result.messages
      .filter((m) => m.ruleId === 'no-restricted-imports' && m.severity === 2)
      .map((m) => m.message);
  }

  const imports = [
    "import { Dialog } from 'radix-ui';",
    "import * as Dialog from '@radix-ui/react-dialog';",
    "export { Slot } from 'radix-ui';",
  ].join('\n');

  it.each([
    'packages/ai-assistant/src/fixture.tsx',
    'packages/teaching-tools/src/fixture.tsx',
    'packages/curriculum/src/fixture.tsx',
    'packages/canvas-engine/src/fixture.tsx',
    'apps/web/src/fixture.tsx',
  ])('rejects Radix imports in %s', async (file) => {
    const errors = await radixErrors(file, imports);
    expect(errors).toHaveLength(3);
    for (const message of errors) expect(message).toMatch(/only used inside @cat\/ui/);
  });

  it('allows Radix inside @cat/ui', async () => {
    expect(await radixErrors('packages/ui/src/components/fixture.tsx', imports)).toEqual([]);
  });
});

describe('the canvas-engine core stays renderer-independent (CR-A2-4)', () => {
  async function restricted(relativePath: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, {
      filePath: path.join(workspaceRoot, relativePath),
      warnIgnored: true,
    });
    if (!result) throw new Error('ESLint returned no result');
    expect(
      result.messages.filter((m) => m.fatal),
      'fixture must parse',
    ).toEqual([]);
    return result.messages
      .filter((m) => m.ruleId === 'no-restricted-imports' && m.severity === 2)
      .map((m) => m.message);
  }

  const renderers = [
    "import { useState } from 'react';",
    "import { jsx } from 'react/jsx-runtime';",
    "import { createRoot } from 'react-dom/client';",
    "import { Application } from 'pixi.js';",
    "import Konva from 'konva';",
    "export { Container } from 'pixi.js';",
  ].join('\n');

  it.each([
    'packages/canvas-engine/src/fixture.ts',
    'packages/canvas-engine/src/store/deep/fixture.ts',
  ])('rejects React, PixiJS and Konva in %s', async (file) => {
    const errors = await restricted(file, renderers);
    expect(errors).toHaveLength(6);
    for (const message of errors) expect(message).toMatch(/renderer-independent \(CR-A2-4\)/);
  });

  it('rejects relative imports of the view layer from the core', async () => {
    const errors = await restricted(
      'packages/canvas-engine/src/store/fixture.ts',
      [
        "import { a } from '../view/canvas-controller';",
        "import { b } from '../view';",
        "import { c } from './view/x';",
        "import { d } from '../../src/view/pixi-renderer';",
      ].join('\n'),
    );
    expect(errors).toHaveLength(4);
    for (const message of errors) expect(message).toMatch(/must not import the view layer/);
  });

  it('allows core imports whose names only contain "view" or "react"', async () => {
    const errors = await restricted(
      'packages/canvas-engine/src/store/fixture.ts',
      [
        "import { a } from '../viewport/viewport';",
        "import { b } from './preview';",
        "import { c } from '@cat/contracts';",
        "import { d } from 'reactive-thing';",
      ].join('\n'),
    );
    expect(errors).toEqual([]);
  });

  it('keeps the Radix restriction in the core', async () => {
    const errors = await restricted(
      'packages/canvas-engine/src/fixture.ts',
      "import { Dialog } from 'radix-ui';",
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/only used inside @cat\/ui/);
  });

  it('allows React and PixiJS in src/view/, where Radix is still forbidden', async () => {
    const file = 'packages/canvas-engine/src/view/fixture.tsx';
    expect(await restricted(file, renderers)).toEqual([]);
    expect(await restricted(file, "import { Dialog } from 'radix-ui';")).toHaveLength(1);
  });

  it('does not restrict React in other packages', async () => {
    expect(
      await restricted(
        'packages/teaching-tools/src/fixture.tsx',
        "import { useState } from 'react';",
      ),
    ).toEqual([]);
  });
});

describe('feature packages write no HTML strings into the DOM (CR-A2-6)', () => {
  async function sinkErrors(relativePath: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, {
      filePath: path.join(workspaceRoot, relativePath),
      warnIgnored: true,
    });
    if (!result) throw new Error('ESLint returned no result');
    expect(
      result.messages.filter((m) => m.fatal),
      'fixture must parse',
    ).toEqual([]);
    return result.messages
      .filter(
        (m) =>
          (m.ruleId === 'no-restricted-properties' || m.ruleId === 'no-restricted-syntax') &&
          m.severity === 2,
      )
      .map((m) => m.message);
  }

  const domSinks = [
    'declare const el: HTMLElement;',
    'declare const frame: HTMLIFrameElement;',
    'declare const range: Range;',
    "el.innerHTML = '<b>x</b>';",
    "el.outerHTML = '<b>x</b>';",
    "el['innerHTML'] = '<b>x</b>';",
    "el.insertAdjacentHTML('beforeend', '<b>x</b>');",
    "document.write('<b>x</b>');",
    "document.writeln('<b>x</b>');",
    "frame.srcdoc = '<b>x</b>';",
    "frame.setAttribute('srcdoc', '<b>x</b>');",
    "range.createContextualFragment('<b>x</b>');",
    "new DOMParser().parseFromString('<b>x</b>', 'text/html');",
    'new window.DOMParser();',
  ].join('\n');

  const jsxSinks = [
    "export const A = () => <div dangerouslySetInnerHTML={{ __html: '<b>x</b>' }} />;",
    'export const B = () => <iframe title="t" srcDoc="<b>x</b>" />;',
  ].join('\n');

  it.each([
    'packages/canvas-engine/src/fixture.ts',
    'packages/canvas-engine/src/view/fixture.ts',
    'packages/teaching-tools/src/fixture.ts',
    'packages/curriculum/src/fixture.ts',
    'packages/ai-assistant/src/fixture.ts',
  ])('rejects DOM HTML sinks in %s', async (file) => {
    const errors = await sinkErrors(file, domSinks);
    expect(errors).toHaveLength(11);
    for (const message of errors) expect(message).toMatch(/\(CR-A2-6\)/);
  });

  it.each(['packages/canvas-engine/src/view/fixture.tsx', 'packages/ai-assistant/src/fixture.tsx'])(
    'rejects dangerouslySetInnerHTML and srcDoc in %s',
    async (file) => {
      const errors = await sinkErrors(file, jsxSinks);
      expect(errors).toHaveLength(2);
      expect(errors[0]).toMatch(/dangerouslySetInnerHTML is an HTML sink/);
      expect(errors[1]).toMatch(/srcDoc is an HTML sink/);
    },
  );

  it('allows text and DOM nodes', async () => {
    const safe = [
      'declare const el: HTMLElement;',
      "el.textContent = '<b>x</b>';",
      "el.append(document.createElement('b'));",
      "el.setAttribute('title', 'x');",
      'export const C = () => <p title="x">{\'<b>x</b>\'}</p>;',
    ].join('\n');
    expect(await sinkErrors('packages/ai-assistant/src/fixture.tsx', safe)).toEqual([]);
  });

  it('keeps the restricted-import rules in the same files', async () => {
    const [result] = await eslint.lintText(
      "import { Application } from 'pixi.js';\nexport { Application };\n",
      {
        filePath: path.join(workspaceRoot, 'packages/canvas-engine/src/fixture.ts'),
      },
    );
    expect(result?.messages.map((m) => m.ruleId)).toEqual(['no-restricted-imports']);
  });

  it('does not apply to the shell and @cat/ui', async () => {
    expect(await sinkErrors('apps/web/src/fixture.tsx', jsxSinks)).toEqual([]);
    expect(await sinkErrors('packages/ui/src/fixture.ts', domSinks)).toEqual([]);
  });
});

describe('the design prototype is a reference only (A1-T12)', () => {
  const PROTOTYPE_RULE = 'cat-boundaries/no-prototype';

  async function prototypeErrors(relativePath: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, {
      filePath: path.join(workspaceRoot, relativePath),
      warnIgnored: true,
    });
    if (!result) throw new Error('ESLint returned no result');
    expect(
      result.messages.filter((m) => m.fatal),
      'fixture must parse',
    ).toEqual([]);
    return result.messages
      .filter((m) => m.ruleId === PROTOTYPE_RULE && m.severity === 2)
      .map((m) => m.message);
  }

  // From apps/web/src or packages/<name>/src, four levels up is the repository root.
  const PROTOTYPE = '../../../../docs/modules/design-system/prototype/src';

  it.each([
    'apps/web/src/fixture.tsx',
    'packages/ui/src/fixture.tsx',
    'packages/canvas-engine/src/fixture.ts',
    'packages/teaching-tools/src/fixture.tsx',
    'packages/curriculum/src/fixture.ts',
    'packages/ai-assistant/src/fixture.tsx',
    'packages/api-client/src/fixture.ts',
  ])('rejects a relative import of the prototype from %s', async (file) => {
    const errors = await prototypeErrors(
      file,
      `import { AppShell } from '${PROTOTYPE}/modules/shell/AppShell';\nexport { AppShell };\n`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/design reference only/);
  });

  it('rejects re-exports, dynamic imports, require() and side-effect imports', async () => {
    const errors = await prototypeErrors(
      'apps/web/src/fixture.ts',
      [
        `export * from '${PROTOTYPE}/modules/ui/index';`,
        `export { SURFACES } from '${PROTOTYPE}/modules/canvas-engine/surfaces';`,
        `export const lazy = () => import('${PROTOTYPE}/App');`,
        `export const data = require('${PROTOTYPE}/prototype-data');`,
        `import '${PROTOTYPE}/modules/ui/tokens.css';`,
      ].join('\n'),
    );
    expect(errors).toHaveLength(5);
  });

  it('rejects anything else under docs/, not only the prototype', async () => {
    const errors = await prototypeErrors(
      'packages/ui/src/fixture.ts',
      "import notes from '../../../../docs/modules/design-system/decisions.md?raw';\nexport { notes };\n",
    );
    expect(errors).toHaveLength(1);
  });

  it('rejects an absolute path into docs/', async () => {
    const absolute = path
      .join(workspaceRoot, '..', 'docs/modules/design-system/prototype/src/App')
      .replaceAll('\\', '/');
    const errors = await prototypeErrors(
      'apps/web/src/fixture.ts',
      `import { App } from '${absolute}';\nexport { App };\n`,
    );
    expect(errors).toHaveLength(1);
  });

  it.each([
    '@prototype/shell',
    'docs/modules/design-system/prototype/src/App',
    '~/docs/modules/design-system/prototype/src/App',
    '@/prototype/modules/shell/store',
  ])('rejects the alias-style specifier %s', async (specifier) => {
    const errors = await prototypeErrors(
      'apps/web/src/fixture.ts',
      `import { x } from '${specifier}';\nexport { x };\n`,
    );
    expect(errors).toHaveLength(1);
  });

  it('rejects a pasted copy of the prototype inside the workspace', async () => {
    const errors = await prototypeErrors(
      'apps/web/src/fixture.ts',
      "import { Dock } from './prototype/modules/shell/dock';\nexport { Dock };\n",
    );
    expect(errors).toHaveLength(1);
  });

  it('allows ordinary imports, including names that merely contain the words', async () => {
    const errors = await prototypeErrors(
      'apps/web/src/fixture.ts',
      [
        "import { a } from '@cat/ui';",
        "import { b } from 'react';",
        "import { c } from './prototype-notes';",
        "import { d } from './docs-link';",
        "import { e } from '@scope/addon-docs';",
        'export const all = [a, b, c, d, e];',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
  });

  it('no stylesheet in apps or packages imports the docs tree (CSS is outside ESLint)', () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.css')) {
          const css = readFileSync(full, 'utf8');
          for (const m of css.matchAll(
            /@import\s+(?:url\()?['"]([^'"]+)['"]|url\(\s*['"]?([^'")]+)/g,
          )) {
            const ref = m[1] ?? m[2] ?? '';
            if (isReferenceImport(full, ref)) offenders.push(`${full}: ${ref}`);
          }
        }
      }
    };
    for (const group of ['apps', 'packages']) walk(path.join(workspaceRoot, group));
    expect(offenders).toEqual([]);
  });
});

describe('the A2-T1 renderer spike is not linted (CR-A2-3)', () => {
  it('ignores packages/*/spike/** and still lints package sources', async () => {
    expect(
      await eslint.isPathIgnored(path.join(workspaceRoot, 'packages/canvas-engine/spike/bench.ts')),
    ).toBe(true);
    expect(
      await eslint.isPathIgnored(path.join(workspaceRoot, 'packages/canvas-engine/src/index.ts')),
    ).toBe(false);
  });
});
