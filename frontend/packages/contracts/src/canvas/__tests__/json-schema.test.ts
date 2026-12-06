// @vitest-environment node
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { toCanvasJsonSchema } from '../json-schema';
import { BACKEND_INITIAL_DOCUMENT, documentWith, sampleElements } from './fixtures';

const schema = toCanvasJsonSchema();
const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false });
addFormats(ajv);
ajv.addSchema(schema);
const schemaId = String(schema['$id']);
const compiled = (ref: string) => {
  const validate = ajv.getSchema(ref);
  if (!validate) throw new Error(`No schema ${ref}`);
  return validate;
};
const validateDocument = compiled(schemaId);
const validateElement = compiled(`${schemaId}#/$defs/Element`);

describe('contracts/canvas/canvas-document.schema.json', () => {
  it('is generated from the Zod schemas and committed (run `pnpm test -u` after a schema change)', async () => {
    await expect(`${JSON.stringify(schema, null, 2)}\n`).toMatchFileSnapshot(
      '../../../../../../contracts/canvas/canvas-document.schema.json',
    );
  });

  it('accepts the same valid documents as the Zod schema', () => {
    expect(
      validateDocument(documentWith(sampleElements())),
      ajv.errorsText(validateDocument.errors),
    ).toBe(true);
    expect(
      validateDocument(BACKEND_INITIAL_DOCUMENT),
      ajv.errorsText(validateDocument.errors),
    ).toBe(true);
  });

  it('exposes $defs/Element for validating a single element (CR-A6-4)', () => {
    for (const el of sampleElements()) {
      expect(validateElement(el), ajv.errorsText(validateElement.errors)).toBe(true);
    }
    expect(validateElement({ ...sampleElements()[0], color: 'red' })).toBe(false);
    expect(validateElement({ ...sampleElements()[0], extra: 1 })).toBe(false);
    expect(validateElement({ ...sampleElements()[1], shape: 'hexagon' })).toBe(false);
  });

  it('enforces the page limit', () => {
    const doc = documentWith([]);
    const pages = Object.fromEntries(
      Array.from({ length: 101 }, (_, i) => {
        const pid = `0193a0b2-7c1e-7a10-9a3e-${String(i).padStart(12, '0')}`;
        return [pid, { id: pid, title: '', background: { color: '#FFFFFF', pattern: 'none' } }];
      }),
    );
    expect(validateDocument({ ...doc, pages, pageOrder: Object.keys(pages) })).toBe(false);
  });
});
