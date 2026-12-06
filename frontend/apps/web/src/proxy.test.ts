import { describe, expect, it } from 'vitest';
import { createBackendProxy, DEFAULT_API_PROXY_TARGET } from './proxy';

describe('createBackendProxy', () => {
  it('proxies /api and /actuator to the default backend when no target is set', () => {
    for (const value of [undefined, '', '   ']) {
      const proxy = createBackendProxy(value);
      expect(Object.keys(proxy)).toEqual(['/api', '/actuator']);
      expect(proxy['/api']?.target).toBe(DEFAULT_API_PROXY_TARGET);
      expect(proxy['/actuator']?.target).toBe(DEFAULT_API_PROXY_TARGET);
    }
  });

  it('uses the configured target', () => {
    const proxy = createBackendProxy('http://backend.internal:9090');
    expect(proxy['/api']).toEqual({ target: 'http://backend.internal:9090', changeOrigin: true });
  });

  it('rejects a malformed target at start-up', () => {
    expect(() => createBackendProxy('not a url')).toThrow();
  });
});
