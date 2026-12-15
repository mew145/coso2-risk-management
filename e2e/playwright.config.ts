import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config para Delta Consult COSO II.
 *
 * Uso:
 *   1. `pnpm install` (en e2e/)
 *   2. `pnpm install:browsers` (descarga Chromium ~150MB, primera vez)
 *   3. Levantar stack: `docker compose up -d` (postgres+redis+backend+frontend)
 *   4. `pnpm test`
 *
 * Variables env opcionales:
 *   E2E_BASE_URL — default http://localhost:5173
 *   E2E_API_URL  — default http://localhost:3000/api/v1
 *   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD — credenciales seed
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false, // tests comparten DB; secuencial evita race conditions
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['html', { open: 'never' }],
    ['list'],
    ...(process.env.CI ? [['github'] as const] : []),
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Timeouts razonables para integración (DB+API+UI)
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  expect: { timeout: 5_000 },
  timeout: 60_000,
  projects: [
    // 1. Setup: login una vez → guarda storageState
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    // 2. Tests de autenticación (login/logout) — SIN storageState (lo testean ellos)
    {
      name: 'auth',
      testMatch: /01-auth\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    // 3. Resto de tests — reusan sesión (sin re-login por test → sin 429)
    {
      name: 'chromium',
      testIgnore: /01-auth\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/admin.json',
      },
    },
  ],
});
