import { defineConfig, devices } from '@playwright/test';

// E2E_PORT lets a local run use its own dev server when 5173 is taken by another checkout:
// reuseExistingServer would otherwise test whatever that server serves.
const PORT = Number(process.env['E2E_PORT'] ?? 5173);
const baseURL = `http://localhost:${PORT}`;

// pnpm sets npm_execpath to its own entry script, so the web server starts with the
// same pnpm that runs this suite (pnpm itself does not need to be on PATH).
const pnpm = process.env['npm_execpath'] ? `node "${process.env['npm_execpath']}"` : 'pnpm';

export default defineConfig({
  testDir: './specs',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `${pnpm} --filter @cat/web dev --port ${PORT}`,
    cwd: '..',
    url: baseURL,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
