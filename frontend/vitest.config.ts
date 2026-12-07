// Workspace-wide Vitest configuration (owner: Agent 1).
// Every package's `src/**/*.test.{ts,tsx}` runs in jsdom with React Testing Library
// matchers. A test that needs Node instead adds `// @vitest-environment node`.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: [
      'apps/*/src/**/*.test.{ts,tsx}',
      'packages/*/src/**/*.test.{ts,tsx}',
      'tooling/**/*.test.ts',
    ],
    // Skeleton packages have no tests yet; an empty run must not hide a broken glob,
    // so this stays false and apps/web plus tooling always contribute tests.
    passWithNoTests: false,
    restoreMocks: true,
    // CI runs on a shared, often busy machine. A UI test of ten user-event steps takes about a
    // second when idle and can pass 5 s (Vitest's default) under load, so allow 15 s. A hung test
    // still fails, just later.
    testTimeout: 15_000,
  },
});
