import { test as base, type Page } from '@playwright/test';

/**
 * Credenciales del admin seed. Override con env vars en CI.
 */
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@deltaconsult.bo';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'Admin@Delta2024!';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000/api/v1';

/**
 * Helper: login UI + esperar dashboard.
 */
export async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/correo/i).fill(ADMIN_EMAIL);
  await page.getByLabel(/contraseña/i).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: /ingresar/i }).click();
  await page.waitForURL(/\/dashboard/);
}

/**
 * Fixture extendida con `loggedPage`: ya logueada con admin.
 */
export const test = base.extend<{ loggedPage: Page }>({
  loggedPage: async ({ page }, use) => {
    await loginAsAdmin(page);
    await use(page);
  },
});

export { expect } from '@playwright/test';
