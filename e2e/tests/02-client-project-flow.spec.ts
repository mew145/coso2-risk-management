import { test, expect } from './fixtures';

test.describe('Flujo cliente → proyecto', () => {
  test('crea cliente, luego proyecto vinculado', async ({ loggedPage: page }) => {
    const ts = Date.now();
    const clientName = `E2E Cliente ${ts}`;
    const nit = String(ts).slice(-10);
    const projectName = `E2E Proyecto ${ts}`;

    // ── Crear cliente ──────────────────────────────────────────────────
    await page.goto('/clients');
    await page.getByRole('button', { name: /nueva empresa|nuevo|crear/i }).first().click();

    await page.getByLabel(/razón social/i).fill(clientName);
    await page.getByLabel(/^NIT/i).fill(nit);
    await page.getByLabel(/sector/i).fill('Tecnología');
    await page.getByLabel(/persona de contacto/i).fill('Juan E2E');
    await page.getByLabel(/teléfono/i).fill('72000000');
    await page.getByLabel(/correo/i).fill(`e2e+${ts}@test.bo`);
    await page.getByRole('button', { name: /^crear$|guardar/i }).click();

    // Verificar aparece en lista
    await expect(page.getByText(clientName)).toBeVisible({ timeout: 10_000 });

    // ── Crear proyecto vinculado al cliente ─────────────────────────────
    await page.goto('/projects');
    await page.getByRole('button', { name: /nuevo proyecto|crear/i }).first().click();

    // Select cliente recién creado
    await page.getByLabel(/cliente|empresa/i).selectOption({ label: new RegExp(clientName) });
    await page.getByLabel(/nombre del proyecto|^nombre/i).first().fill(projectName);

    // Fechas: inicio hoy, fin en 6 meses
    const today = new Date().toISOString().slice(0, 10);
    const future = new Date(Date.now() + 180 * 86400_000).toISOString().slice(0, 10);
    await page.getByLabel(/inicio/i).fill(today);
    await page.getByLabel(/fin/i).fill(future);

    // Manager + supervisor: cualquier user activo
    const managerSelect = page.getByLabel(/gerente/i);
    await managerSelect.selectOption({ index: 1 });
    const supSelect = page.getByLabel(/supervisor/i);
    await supSelect.selectOption({ index: 1 });

    await page.getByRole('button', { name: /^crear$|guardar/i }).click();

    // Verificar proyecto aparece
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 10_000 });
  });
});
