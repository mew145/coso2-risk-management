import { test, expect, selectFirstReportProject } from './fixtures';

test.describe('Reportes', () => {
  test('página de reportes carga, muestra placeholder sin proyecto', async ({ loggedPage: page }) => {
    await page.goto('/reportes');
    await expect(page.getByRole('heading', { name: /reportes/i })).toBeVisible();
    // Sin proyecto seleccionado, debe mostrar mensaje placeholder
    await expect(page.getByText(/selecciona un proyecto/i)).toBeVisible();
  });

  test('al seleccionar proyecto, muestra cards de descarga', async ({ loggedPage: page }) => {
    await selectFirstReportProject(page);

    await expect(page.getByText('Resumen Ejecutivo').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Riesgos (Excel)').first()).toBeVisible();
  });
});
