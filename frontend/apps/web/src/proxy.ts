import type { ProxyOptions } from 'vite';

/** Backend origin used when `API_PROXY_TARGET` is not set. */
export const DEFAULT_API_PROXY_TARGET = 'http://localhost:8080';

/** Request path prefixes that the dev and preview servers forward to the backend. */
export const PROXIED_PATHS = ['/api', '/actuator'] as const;

/**
 * Builds the Vite proxy table for the backend. `target` comes from the
 * `API_PROXY_TARGET` environment variable; an empty or missing value falls back
 * to the default local backend.
 */
export function createBackendProxy(target: string | undefined): Record<string, ProxyOptions> {
  const resolved = target?.trim() ? target.trim() : DEFAULT_API_PROXY_TARGET;
  // Fail fast at server start-up on a malformed value instead of on the first request.
  new URL(resolved);
  return Object.fromEntries(
    PROXIED_PATHS.map((path) => [path, { target: resolved, changeOrigin: true }]),
  );
}
