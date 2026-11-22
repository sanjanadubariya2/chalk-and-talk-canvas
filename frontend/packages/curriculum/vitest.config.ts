import { defineConfig } from 'vitest/config';

// Package-local config until the A1-T1 workspace-wide Vitest setup exists.
// Logic tests run in Node; the PDF loader test uses pdfjs-dist's Node path.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 20000,
  },
});
