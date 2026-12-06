import { type ApiClient } from './client';
import { ApiError } from './problem';
import { queryKey } from './query';

/**
 * `GET /system/capabilities` (API contract §2). Hand-written until A1-T3 generates the API types
 * from contracts/openapi/openapi.json.
 */
export interface Capabilities {
  canvasSchemaVersion: number;
  features: {
    ai: boolean;
    curriculum: boolean;
    pdfImport: boolean;
    revisions: boolean;
    sharing: boolean;
  };
  limits: {
    maxDocumentBytes: number;
    maxImageBytes: number;
    maxPdfBytes: number;
  };
}

export type CapabilityFeature = keyof Capabilities['features'];
export const CAPABILITY_FEATURES: readonly CapabilityFeature[] = [
  'ai',
  'curriculum',
  'pdfImport',
  'revisions',
  'sharing',
];

export const CAPABILITIES_PATH = '/system/capabilities';
export const capabilitiesQueryKey = queryKey('system', 'capabilities');

/**
 * Fetches and checks the capabilities document. A feature missing from the response counts as
 * off; any other shape the contract does not describe is an error, so nothing is guessed on.
 */
export async function fetchCapabilities(
  client: ApiClient,
  signal?: AbortSignal,
): Promise<Capabilities> {
  const body = await client.fetch<unknown>(CAPABILITIES_PATH, signal ? { signal } : {});
  const parsed = parseCapabilities(body);
  if (!parsed) {
    throw new ApiError({
      status: 200,
      code: 'UNEXPECTED_RESPONSE',
      method: 'GET',
      path: CAPABILITIES_PATH,
    });
  }
  return parsed;
}

export function parseCapabilities(body: unknown): Capabilities | undefined {
  if (!isRecord(body) || !isRecord(body['features']) || !isRecord(body['limits'])) return undefined;
  const { features, limits } = body as {
    features: Record<string, unknown>;
    limits: Record<string, unknown>;
  };
  const version = body['canvasSchemaVersion'];
  if (typeof version !== 'number' || !Number.isInteger(version)) return undefined;
  for (const feature of CAPABILITY_FEATURES) {
    if (feature in features && typeof features[feature] !== 'boolean') return undefined;
  }
  const limitKeys = ['maxDocumentBytes', 'maxImageBytes', 'maxPdfBytes'] as const;
  if (!limitKeys.every((key) => typeof limits[key] === 'number' && limits[key] >= 0)) {
    return undefined;
  }
  return {
    canvasSchemaVersion: version,
    features: {
      ai: features['ai'] === true,
      curriculum: features['curriculum'] === true,
      pdfImport: features['pdfImport'] === true,
      revisions: features['revisions'] === true,
      sharing: features['sharing'] === true,
    },
    limits: {
      maxDocumentBytes: limits['maxDocumentBytes'] as number,
      maxImageBytes: limits['maxImageBytes'] as number,
      maxPdfBytes: limits['maxPdfBytes'] as number,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
