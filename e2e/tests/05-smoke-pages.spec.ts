import { test, expect } from './fixtures';

/**
 * Smoke tests: cada página principal carga sin errores ni excepciones.
 * Detecta regresiones de rutas + render básico.
 */
const PAGES = [
  { url: '/dashboard', heading: /dashboard|bienvenido/i },
  { url: '/clients', heading: /empresas|clientes/i },
  { url: '/projects', heading: /proyectos/i },
  { url: '/questionnaires', heading: /cuestionarios/i },
  { url: '/questionnaires/instances', heading: /instancias|cuestionarios/i },
  { url: '/risks', heading: /riesgos/i },
  { url: '/kri', heading: /kri|indicadores/i },
  { url: '/reportes', heading: /reportes/i },
  { url: '/notifications', heading: /notificaciones/i },
  { url: '/profile', heading: /perfil/i },
  { url: '/settings', heading: /configuración/i },
  { url: '/admin/users', heading: /usuarios/i },
  { url: '/admin/audit', heading: /trazabilidad|auditoría/i },
] as const;

test.describe('Smoke: páginas principales cargan', () => {
  for (const p of PAGES) {
    test(`${p.url} carga sin errores`, async ({ loggedPage: page }) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));

      await page.goto(p.url);
      await expect(page.getByRole('heading', { name: p.heading }).first()).toBeVisible({ timeout: 10_000 });

      expect(errors, `Errores JS en ${p.url}: ${errors.join('; ')}`).toEqual([]);
    });
  }

  test('páginas legales públicas (sin auth)', async ({ page }) => {
    await page.goto('/legal/privacy');
    await expect(page.getByRole('heading', { name: /privacidad/i }).first()).toBeVisible();

    await page.goto('/legal/terms');
    await expect(page.getByRole('heading', { name: /términos/i }).first()).toBeVisible();
  });
});
