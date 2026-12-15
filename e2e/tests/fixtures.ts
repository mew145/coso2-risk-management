import { test as base, expect, type Page } from '@playwright/test';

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
  // Selectores por id (estables ante rediseños del formulario)
  await page.locator('#email').fill(ADMIN_EMAIL);
  await page.locator('#password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: /iniciar sesión|ingresar/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
}

/** /reportes: elige el primer proyecto de la lista (botones con aria-pressed). */
export async function selectFirstReportProject(page: Page): Promise<void> {
  await page.goto('/reportes');
  const project = page.locator('main button[aria-pressed]').first();
  await project.click();
  await expect(project).toHaveAttribute('aria-pressed', 'true');
}

/**
 * Fixture extendida con `loggedPage`. La sesión viene del storageState del
 * proyecto (login único en auth.setup.ts) → no re-loguea por test (evita 429).
 * Fallback: si no hay sesión (storageState ausente), hace login UI.
 */
export const test = base.extend<{ loggedPage: Page }>({
  loggedPage: async ({ page }, use) => {
    await page.goto('/dashboard');
    // Si storageState no autenticó (redirige a /login), hacer login UI como fallback
    if (/\/login/.test(page.url())) {
      await loginAsAdmin(page);
    }
    await use(page);
  },
});

export { expect };
