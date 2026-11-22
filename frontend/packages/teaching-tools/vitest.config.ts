import { defineConfig } from 'vitest/config';

// Package-local config. When A1-T1 adds the workspace-wide Vitest setup, this
// package should be picked up by it and this file can be removed.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
