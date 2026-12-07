import { defineConfig, devices } from '@playwright/test';
import { DEVICES } from './support/devices';

// E2E_PORT lets a local run use its own dev server when 5173 is taken by another checkout:
// reuseExistingServer would otherwise test whatever that server serves.
const PORT = Number(process.env['E2E_PORT'] ?? 5173);
const baseURL = `http://localhost:${PORT}`;

// pnpm sets npm_execpath to its own entry script, so the web server starts with the
// same pnpm that runs this suite (pnpm itself does not need to be on PATH).
const pnpm = process.env['npm_execpath'] ? `node "${process.env['npm_execpath']}"` : 'pnpm';

// Either path separator, so the split also holds on Windows.
const DEVICE_MATRIX = /[\\/]specs[\\/]devices[\\/][^\\/]+\.spec\.ts$/;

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
  projects: [
    // Every spec except the device matrix runs once, on desktop Chrome.
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: DEVICE_MATRIX },
    // A1-T17 (ADR-025): the device matrix runs only specs/devices, once per emulated device, so
    // the rest of the suite is not multiplied. These are emulation, not real hardware (A1-T9).
    ...DEVICES.map((device) => ({
      name: `emulation: ${device.name}`,
      testMatch: DEVICE_MATRIX,
      metadata: { device },
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: device.width, height: device.height },
        deviceScaleFactor: device.dpr,
        // Chromium reports `pointer: coarse` only for an emulated mobile device with touch.
        hasTouch: device.touch,
        isMobile: device.touch,
      },
    })),
  ],
  webServer: {
    command: `${pnpm} --filter @cat/web dev --port ${PORT}`,
    cwd: '..',
    url: baseURL,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
