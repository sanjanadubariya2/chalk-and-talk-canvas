// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { describe, expect, it } from 'vitest';

const contract = fileURLToPath(
  new URL('../../../../../contracts/openapi/openapi.json', import.meta.url),
);
const generated = fileURLToPath(new URL('../generated/openapi.ts', import.meta.url));

describe('generated OpenAPI types (A1-T3)', () => {
  it('match contracts/openapi/openapi.json; run `pnpm gen:api` after a contract change', async () => {
    const schema = JSON.parse(readFileSync(contract, 'utf8')) as Parameters<typeof openapiTS>[0];
    const expected = astToString(await openapiTS(schema));
    const committed = readFileSync(generated, 'utf8').replace(/\r\n/g, '\n');
    expect(
      committed.endsWith(expected),
      'src/generated/openapi.ts is stale: run `pnpm gen:api`',
    ).toBe(true);
  }, 30_000);
});
