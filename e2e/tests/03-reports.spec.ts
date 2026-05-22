import { test, expect } from './fixtures';

test.describe('Reportes', () => {
  test('página de reportes carga, muestra placeholder sin proyecto', async ({ loggedPage: page }) => {
    await page.goto('/reportes');
    await expect(page.getByRole('heading', { name: /reportes/i })).toBeVisible();
    // Sin proyecto seleccionado, debe mostrar mensaje placeholder
    await expect(page.getByText(/selecciona un proyecto/i)).toBeVisible();
  });

  test('al seleccionar proyecto, muestra cards de descarga', async ({ loggedPage: page }) => {
    await page.goto('/reportes');

    // Seleccionar primer proyecto disponible
    const projectSelect = page.locator('select').first();
    const options = await projectSelect.locator('option').count();
    test.skip(options < 2, 'No hay proyectos seed disponibles');
    await projectSelect.selectOption({ index: 1 });

    // Aparecen secciones: Diagnósticos, Riesgos, Resumen Ejecutivo
    await expect(page.getByText(/diagnóstico|riesgos del proyecto|resumen ejecutivo/i).first()).toBeVisible({ timeout: 10_000 });
  });
});
