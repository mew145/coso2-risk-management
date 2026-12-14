# Spec — Centro de Reportes v2 (workspace + preview embebido + rediseño PDF)

**Fecha:** 2026-06-05 · **Aprobado por:** usuario (workspace 2 paneles · preview PDF real embebido · UI + diseño de PDFs)

## Problema

ReportesPage actual: selector `<select>` plano, descarga a ciegas (sin vista previa), cards utilitarias sin jerarquía. PDFs funcionales pero diseño básico. CGR G/CE-018 exige presentación profesional (10 cualidades §7.1, tablas/matrices/gráficas).

## Decisiones

1. **Preview = PDF real embebido.** Fetch blob autenticado → `URL.createObjectURL` → `<iframe>` (visor nativo del navegador). Lo que ves = lo que exportas. Cero deps nuevas.
2. **Workspace 2 paneles.** Izquierda: selector rico de proyectos. Derecha: galería de reportes agrupada + panel de preview.
3. **Rediseño visual de PDFs.** Portada v2, página "Resumen en una mirada", headers/footers consistentes, tablas con jerarquía. Informes CGR oficiales: estructura RÍGIDA intocada, solo estética.

## Mitigación costo de regeneración (aprobada)

- **Capa 1 (cliente):** `Map` `${projectId}:${reportKey}` → blob URL. Primer click genera; siguientes instantáneos. **Exportar reutiliza el blob** (cero segunda generación). Invalidación: botón Regenerar + limpieza al cambiar proyecto (`revokeObjectURL`). Generación solo por click explícito.
- **Capa 2 (existente):** `reportRateLimiter` en todas las rutas `/reports`.
- **Capa 3 (historial):** panel muestra "Última versión hace X" con **Ver última** (descarga `/reports/history/:id/download`, cero regeneración) vs **Generar nueva**.
- Descartado: caché Redis server-side (complejidad sin beneficio a este volumen).

## Frontend

### Componentes nuevos (`frontend/src/components/reports/`)
- `ProjectPicker.tsx` — búsqueda nombre/cliente + filtro estado; card: cliente, badge estado, badge `reportStage`, CPO con color, nº cuestionarios + % avance. Selección → resaltado navy. `?projectId=` en URL (deep-link).
- `ReportPreview.tsx` — panel preview: toolbar (título, tiempo de generación, Exportar, Regenerar, Ver última del historial, Cerrar) + `<iframe>` con blob URL. XLSX sin preview (descarga directa).
- `ReportGallery.tsx` — grupos: Estadísticos (7) · Oficiales CGR (4) · Exportes (2) · Por cuestionario (lista compacta con progreso). Card con mini-ilustración SVG estática del tipo de gráfica + badge PDF/XLSX/Oficial.
- `useReportBlob.ts` (hook) — caché de blobs + fetch + revoke.

### `ReportesPage.tsx` (reescritura)
Workspace 2 paneles. Consolidado multi-proyecto + Historial como secciones/tabs del panel derecho. Checklist CGR se mantiene. Link al Constructor se mantiene.

### Sin cambios
Endpoints (17), RBAC, builder drag-drop, historial backend.

## Backend (solo presentación, cero cambios de datos/endpoints)

### `pdf-styles.ts` rework
- Portada v2: franja navy + logo, título grande, tag dorado, grid ficha técnica, pie confidencialidad.
- Header band por página: título corto + ref normativa; footer `X de Y`.
- Helpers de tabla: zebra, header navy, números a la derecha, totales bold.
- Helper "Resumen en una mirada": KPIs grandes + mini-gráfica (infra `chart-svg` existente).

### Renderers
- Estadísticos (7): usan `stat-report-base` → heredan portada/footer nuevos + página resumen.
- CGR oficiales (ejecutivo/analítico): SOLO tipografía/portada. Secciones a–i y 4 atributos intocados.

## Verificación
`npx tsc --noEmit` back+front · `npx vitest run` backend (tests stat-reports + chart-svg existentes pasan) · `npm run build` frontend · preview manual en navegador.
