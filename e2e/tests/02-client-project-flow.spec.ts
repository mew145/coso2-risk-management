import { test, expect } from './fixtures';

test.describe('Flujo cliente → proyecto', () => {
  test('crea cliente, luego proyecto vinculado', async ({ loggedPage: page }) => {
    const ts = Date.now();
    const clientName = `E2E Cliente ${ts}`;
    const nit = String(ts).slice(-10);
    const projectName = `E2E Proyecto ${ts}`;

    // ── Crear cliente ──────────────────────────────────────────────────
    await page.goto('/clients');
    await page.getByRole('button', { name: /nueva empresa/i }).first().click();

    // Selectores por id (estables ante rediseño de labels)
    await page.locator('#businessName').fill(clientName);
    await page.locator('#nit').fill(nit);
    await page.locator('#sector').fill('Tecnología');
    await page.locator('#address').fill('Av. E2E #123, La Paz');
    await page.locator('#contactPerson').fill('Juan E2E');
    await page.locator('#phone').fill('72000000');
    await page.locator('#email').fill(`e2e+${ts}@test.bo`);
    await page.getByRole('button', { name: /crear empresa/i }).click();

    // Verificar aparece en lista
    await expect(page.getByText(clientName)).toBeVisible({ timeout: 10_000 });

    // ── Crear proyecto vinculado al cliente ─────────────────────────────
    await page.goto('/projects');
    await page.getByRole('button', { name: /nuevo proyecto/i }).first().click();

    // Select cliente recién creado — el option es "{businessName} — {nit}"
    await page.locator('#clientId').selectOption({ label: `${clientName} — ${nit}` });
    await page.locator('#name').fill(projectName);

    const today = new Date().toISOString().slice(0, 10);
    const future = new Date(Date.now() + 180 * 86400_000).toISOString().slice(0, 10);
    await page.locator('#periodStart').fill(today);
    await page.locator('#periodEnd').fill(future);

    // Manager + supervisor: primer usuario disponible
    await page.locator('#managerId').selectOption({ index: 1 });
    await page.locator('#supervisorId').selectOption({ index: 1 });

    await page.getByRole('button', { name: /crear proyecto/i }).click();

    // Verificar proyecto aparece
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 10_000 });

    // ── Cleanup: soft-delete del proyecto + cliente creados ─────────────
    // Evita acumular basura E2E en la BD entre corridas.
    await cleanupByName(page, projectName, clientName);
  });
});

/**
 * Borra (soft-delete) el proyecto y cliente E2E creados, vía API con el token
 * de sesión. Best-effort: no falla el test si la limpieza falla.
 */
async function cleanupByName(page: import('@playwright/test').Page, projectName: string, clientName: string) {
  try {
    await page.evaluate(async ({ projectName, clientName }) => {
      const token = localStorage.getItem('accessToken');
      const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const base = 'http://localhost:3000/api/v1';
      const proj = await (await fetch(`${base}/projects?limit=100&search=${encodeURIComponent(projectName)}`, { headers: H })).json();
      for (const x of proj.data?.items ?? []) {
        if (x.name === projectName) await fetch(`${base}/projects/${x.id}`, { method: 'DELETE', headers: H });
      }
      const cli = await (await fetch(`${base}/clients?limit=100&search=${encodeURIComponent(clientName)}`, { headers: H })).json();
      for (const x of cli.data?.items ?? []) {
        if (x.businessName === clientName) await fetch(`${base}/clients/${x.id}`, { method: 'DELETE', headers: H });
      }
    }, { projectName, clientName });
  } catch {
    // best-effort
  }
}
