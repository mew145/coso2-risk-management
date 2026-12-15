import { test, expect, ADMIN_EMAIL, ADMIN_PASSWORD, loginAsAdmin } from './fixtures';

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

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login/);

    // La sesión no se recupera volviendo a una página protegida
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('una sesión guardada sin perfil lo recupera al recargar (menú y acciones visibles)', async ({ page }) => {
    await loginAsAdmin(page);
    // Estado que dejaba recargar la página antes de que respondiera /users/me
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('auth-storage') ?? '{}');
      raw.state.user = null;
      localStorage.setItem('auth-storage', JSON.stringify(raw));
    });
    await page.goto('/risks');
    await expect(page.locator('aside').getByRole('link', { name: /proyectos/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /nuevo riesgo/i })).toBeVisible();
  });
});
