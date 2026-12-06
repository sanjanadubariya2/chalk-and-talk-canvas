import { describe, expect, it } from 'vitest';
import { ApiError, createQueryClient, queryKey, shouldRetryQuery } from '../index';

const err = (status: number, code: ApiError['code']) =>
  new ApiError({ status, code, method: 'GET', path: '/x' });

describe('queryKey', () => {
  it('follows [module, resource, ...params]', () => {
    expect(queryKey('curriculum', 'course', 'c1')).toEqual(['curriculum', 'course', 'c1']);
    expect(queryKey('board', 'list', { page: 0 })).toEqual(['board', 'list', { page: 0 }]);
  });

  it('requires a module and a resource', () => {
    expect(() => queryKey('', 'x')).toThrow(TypeError);
    expect(() => queryKey('x', '')).toThrow(TypeError);
  });
});

describe('createQueryClient', () => {
  it('retries network failures and 5xx, never 4xx, FEATURE_DISABLED or non-API errors', () => {
    expect(shouldRetryQuery(0, err(0, 'NETWORK_ERROR'))).toBe(true);
    expect(shouldRetryQuery(1, err(500, 'INTERNAL_ERROR'))).toBe(true);
    expect(shouldRetryQuery(2, err(500, 'INTERNAL_ERROR'))).toBe(false);
    expect(shouldRetryQuery(0, err(503, 'FEATURE_DISABLED'))).toBe(false);
    expect(shouldRetryQuery(0, err(401, 'UNAUTHENTICATED'))).toBe(false);
    expect(shouldRetryQuery(0, err(429, 'RATE_LIMITED'))).toBe(false);
    expect(shouldRetryQuery(0, new Error('bug'))).toBe(false);
  });

  it('applies the defaults and lets callers override them', () => {
    const client = createQueryClient({ defaultOptions: { queries: { staleTime: 5 } } });
    const defaults = client.getDefaultOptions();
    expect(defaults.queries?.retry).toBe(shouldRetryQuery);
    expect(defaults.queries?.staleTime).toBe(5);
    expect(defaults.mutations?.retry).toBe(false);
  });
});
