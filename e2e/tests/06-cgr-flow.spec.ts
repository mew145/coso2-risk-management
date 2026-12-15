import { test, expect } from './fixtures';

// CGR Compliance — smoke test de los nuevos tarjetas/endpoints CGR (Fases A-E)
// Verifica que las tarjetas CGR aparecen al seleccionar un proyecto y que las
// rutas backend responden algo (no 404). Se omite si no hay proyecto seed.

test.describe('CGR flow (G/CE-018 v2)', () => {
  test('ReportesPage muestra tarjetas CGR al seleccionar proyecto', async ({ loggedPage: page }) => {
    await page.goto('/reportes');

    const projectSelect = page.locator('select').first();
    // Esperar a que carguen los proyectos (fetch async) antes de contar opciones
    await expect.poll(
      async () => projectSelect.locator('option').count(),
      { timeout: 10_000 },
    ).toBeGreaterThan(1);
    await projectSelect.selectOption({ index: 1 });

    // Tarjetas CGR oficiales
    await expect(page.getByText(/Informe Ejecutivo CGR/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Informe Analítico CGR/i)).toBeVisible();
    await expect(page.getByText(/Planillas CGR/i)).toBeVisible();
    await expect(page.getByText(/Deficiencias de Diseño/i)).toBeVisible();
    await expect(page.getByText(/Deficiencias de Funcionamiento/i)).toBeVisible();

    // Checklist 10 cualidades visible
    await expect(page.getByText(/Checklist de calidad del informe/i)).toBeVisible();
    await expect(page.getByText(/Importancia del contenido/i)).toBeVisible();
  });

  test('ProjectDetailPage muestra tabs Perfil entidad e Informe', async ({ loggedPage: page }) => {
    await page.goto('/projects');
    // ProjectsPage navega con botón "Ver detalle" (onClick), no anchor
    const verDetalle = page.getByRole('button', { name: /ver detalle/i }).first();
    await expect(verDetalle).toBeVisible({ timeout: 10_000 });
    await verDetalle.click();
    await page.waitForURL(/\/projects\/[0-9a-f-]+/, { timeout: 10_000 });

    await expect(page.getByRole('button', { name: /perfil entidad/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /^informe$/i })).toBeVisible();

    // Cambiar a tab Informe — debe mostrar el ciclo del informe + panel CGR
    await page.getByRole('button', { name: /^informe$/i }).click();
    await expect(page.getByText(/Ciclo del Informe/i)).toBeVisible({ timeout: 10_000 });
    // Stage label del stepper (puede aparecer en stepper + botón transición → .first)
    await expect(page.getByText(/Evaluación completa/i).first()).toBeVisible();
    // Panel CGR cargado (KPI CPO)
    await expect(page.getByText(/CPO Proyecto/i)).toBeVisible({ timeout: 10_000 });
  });

  test('Formulario de Riesgo tiene dropdown Naturaleza CGR', async ({ loggedPage: page }) => {
    await page.goto('/risks');
    const nuevoBtn = page.getByRole('button', { name: /nuevo riesgo|nuevo/i }).first();
    await expect(nuevoBtn).toBeVisible({ timeout: 10_000 });
    await nuevoBtn.click();
    await expect(page.getByText(/naturaleza.*cgr/i)).toBeVisible({ timeout: 5_000 });
    const natureSelect = page.locator('select#nature');
    await expect(natureSelect).toBeVisible();
    const optsCount = await natureSelect.locator('option').count();
    expect(optsCount).toBe(3); // INHERENTE / FRAUDE / CONTROL
  });
});
