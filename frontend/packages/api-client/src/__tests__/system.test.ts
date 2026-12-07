import { describe, expect, it } from 'vitest';
import {
  capabilitiesQueryKey,
  createApiClient,
  fetchCapabilities,
  parseCapabilities,
} from '../index';
import { json, scriptedFetch } from './helpers';

const valid = {
  canvasSchemaVersion: 1,
  features: {
    ai: false,
    curriculum: true,
    curriculumSearch: false,
    pdfImport: false,
    revisions: false,
    sharing: true,
  },
  limits: { maxDocumentBytes: 5242880, maxImageBytes: 20971520, maxPdfBytes: 52428800 },
};

describe('capabilities (API contract §2)', () => {
  it('fetches GET /api/v1/system/capabilities', async () => {
    const { fetch, calls } = scriptedFetch(() => json(valid));
    await expect(fetchCapabilities(createApiClient({ fetch }))).resolves.toEqual(valid);
    expect(calls[0]?.url).toBe('/api/v1/system/capabilities');
    expect(capabilitiesQueryKey).toEqual(['system', 'capabilities']);
  });

  it('treats a missing feature as off', () => {
    const features: Partial<typeof valid.features> = { ...valid.features };
    delete features.sharing;
    expect(parseCapabilities({ ...valid, features })?.features.sharing).toBe(false);
  });

  it('reads curriculumSearch as on only when it is true', () => {
    const withoutSearch: Partial<typeof valid.features> = { ...valid.features };
    delete withoutSearch.curriculumSearch;
    expect(
      parseCapabilities({ ...valid, features: withoutSearch })?.features.curriculumSearch,
    ).toBe(false);
    expect(
      parseCapabilities({ ...valid, features: { ...valid.features, curriculumSearch: true } })
        ?.features.curriculumSearch,
    ).toBe(true);
  });

  it('rejects shapes the contract does not describe', async () => {
    expect(parseCapabilities(null)).toBeUndefined();
    expect(
      parseCapabilities({ ...valid, features: { ...valid.features, ai: 'yes' } }),
    ).toBeUndefined();
    expect(parseCapabilities({ ...valid, limits: {} })).toBeUndefined();
    expect(parseCapabilities({ ...valid, canvasSchemaVersion: '1' })).toBeUndefined();

    const { fetch } = scriptedFetch(() => json({ features: true }));
    await expect(fetchCapabilities(createApiClient({ fetch }))).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });
});
