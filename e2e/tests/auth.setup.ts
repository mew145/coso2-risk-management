import { test as setup, expect } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './fixtures';

const AUTH_FILE = 'playwright/.auth/admin.json';

/**
 * Login UNA sola vez y persiste el storageState (localStorage con JWT).
 * Los demás tests reusan este estado → sin re-login por test → sin rate-limit 429.
 */
setup('authenticate admin', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#email').fill(ADMIN_EMAIL);
  await page.locator('#password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: /iniciar sesión|ingresar/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().storageState({ path: AUTH_FILE });
});
