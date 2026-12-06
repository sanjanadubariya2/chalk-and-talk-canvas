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
  },
});
