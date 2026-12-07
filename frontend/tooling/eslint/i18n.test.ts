// @vitest-environment node
//
// Internationalisation lint rules (A1-T15). Runs the real workspace ESLint config against fixture
// sources placed, virtually, in the shell and @cat/ui, and asserts which ones are rejected.
// Nothing is written to disk.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';
import { logicalReplacement } from './cat-i18n.js';

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

let eslint: ESLint;

beforeAll(async () => {
  eslint = new ESLint({ cwd: workspaceRoot });
  await eslint.lintText('export {};\n', {
    filePath: path.join(workspaceRoot, 'apps/web/src/warmup.ts'),
  });
}, 60_000);

/** Lints `code` as the file `relativePath` and returns the cat-i18n messages, by rule. */
async function i18nErrors(relativePath: string, code: string): Promise<string[]> {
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
    .filter((m) => m.ruleId?.startsWith('cat-i18n/') && m.severity === 2)
    .map((m) => `${m.ruleId}: ${m.message}`);
}

const SHELL = 'apps/web/src/layout/Fixture.tsx';
const UI = 'packages/ui/src/components/Fixture.tsx';

describe('cat-i18n/no-literal-ui-text', () => {
  it('rejects text written into JSX', async () => {
    const errors = await i18nErrors(SHELL, 'export const A = () => <p>Sign in</p>;\n');
    expect(errors).toEqual([expect.stringContaining('no-literal-ui-text')]);
    expect(errors[0]).toContain('"Sign in"');
  });

  it('rejects literal strings in props people read or hear', async () => {
    const code = [
      'export const A = () => (',
      '  <>',
      '    <button aria-label="Close" />',
      '    <input placeholder={`Search`} />',
      '    <img alt="Board preview" />',
      '    <span title={true ? "On" : "Off"} />',
      '  </>',
      ');',
      '',
    ].join('\n');
    const errors = await i18nErrors(UI, code);
    expect(errors).toHaveLength(4);
    expect(errors.join('\n')).toMatch(/aria-label[\s\S]*placeholder[\s\S]*alt[\s\S]*title/);
  });

  it('rejects a literal string rendered as a child expression', async () => {
    const errors = await i18nErrors(
      SHELL,
      "export const A = () => <p>{'Not available yet'}</p>;\n",
    );
    expect(errors).toHaveLength(1);
  });

  it('accepts text from the catalogue, punctuation and non-text props', async () => {
    const code = [
      'declare const t: (id: string) => string;',
      'export const A = () => (',
      '  <p aria-label={t("layout.mainNav")} className="p-2" data-testid="x" role="status">',
      "    {t('boards.title')} · 3 / 4 {' '}",
      '  </p>',
      ');',
      '',
    ].join('\n');
    expect(await i18nErrors(SHELL, code)).toEqual([]);
  });

  it('does not apply to tests, dev galleries or board/** (extracted in part 2)', async () => {
    const code = 'export const A = () => <p>Sign in</p>;\n';
    expect(await i18nErrors('apps/web/src/layout/Fixture.test.tsx', code)).toEqual([]);
    expect(await i18nErrors('apps/web/src/dev/Fixture.tsx', code)).toEqual([]);
    expect(await i18nErrors('apps/web/src/board/Fixture.tsx', code)).toEqual([]);
  });
});

describe('cat-i18n/logical-classes', () => {
  it('rejects left and right classes in className, cn() and class records', async () => {
    const code = [
      'declare const cn: (...c: string[]) => string;',
      "const sizes = { sm: 'pl-2 pr-4' };",
      'export const A = () => (',
      '  <div className="ml-auto text-left">',
      "    <span className={cn('border-l', 'md:right-0')} />",
      '    <span className={sizes.sm} />',
      '  </div>',
      ');',
      '',
    ].join('\n');
    const errors = await i18nErrors(UI, code);
    expect(
      errors.map((e) => /Use "([^"]+)" instead of "([^"]+)"/.exec(e)?.slice(1).join(' < ')),
    ).toEqual(
      expect.arrayContaining([
        'ps-2 < pl-2',
        'pe-4 < pr-4',
        'ms-auto < ml-auto',
        'text-start < text-left',
        'border-s < border-l',
        'md:end-0 < md:right-0',
      ]),
    );
    expect(errors).toHaveLength(6);
  });

  it('accepts logical classes and direction-neutral centring', async () => {
    const code =
      'export const A = () => <div className="ms-2 pe-4 start-0 border-e left-1/2 -translate-x-1/2 text-start" />;\n';
    expect(await i18nErrors(UI, code)).toEqual([]);
  });
});

describe('logicalReplacement', () => {
  it.each([
    ['ml-2', 'ms-2'],
    ['-mr-2', '-me-2'],
    ['pl-[3px]', 'ps-[3px]'],
    ['focus:left-2', 'focus:start-2'],
    ['right-0', 'end-0'],
    ['border-r-2', 'border-e-2'],
    ['rounded-tl-md', 'rounded-ss-md'],
    ['rounded-r', 'rounded-e'],
    ['text-right', 'text-end'],
    ['float-left', 'float-start'],
    ['sm:!pr-1', 'sm:!pe-1'],
  ])('%s becomes %s', (token, logical) => {
    expect(logicalReplacement(token)).toBe(logical);
  });

  it.each(['ms-2', 'left-1/2', 'mx-2', 'px-4', 'text-center', 'border-x', 'inset-x-0'])(
    'leaves %s alone',
    (token) => {
      expect(logicalReplacement(token)).toBeNull();
    },
  );
});
