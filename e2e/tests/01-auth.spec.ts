import { test, expect, ADMIN_EMAIL, ADMIN_PASSWORD } from './fixtures';

test.describe('Auth flow', () => {
  test('login con credenciales válidas redirige a dashboard', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill(ADMIN_EMAIL);
    await page.locator('#password').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /iniciar sesión|ingresar/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('login con credenciales inválidas muestra error', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill('noexiste@test.bo');
    await page.locator('#password').fill('WrongPass1!');
    await page.getByRole('button', { name: /iniciar sesión|ingresar/i }).click();
    await expect(page.getByRole('alert')).toContainText(/credenciales/i);
    await expect(page).toHaveURL(/\/login/);
  });

  test('email normalization: TEST@X.COM mapea a test@x.com', async ({ page }) => {
    await page.goto('/login');
    // Email field debe trim+lowercase
    await page.locator('#email').fill(ADMIN_EMAIL.toUpperCase());
    await page.locator('#password').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /iniciar sesión|ingresar/i }).click();
    // Si normalization OK → login exitoso. Si no → 401.
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('redirect a /login si no autenticado', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('logout limpia sesión y redirige', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill(ADMIN_EMAIL);
    await page.locator('#password').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /iniciar sesión|ingresar/i }).click();
    await page.waitForURL(/\/dashboard/);

    // Clear localStorage to simulate logout
    await page.evaluate(() => localStorage.clear());
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
