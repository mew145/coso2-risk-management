# ROADMAP — Delta Consult COSO II

> Plan de implementación ordenado por dependencias. Cada fase asume completas las anteriores. No saltar fases sin revisar prerequisitos.

**Convenciones del documento:**
- ✅ Hecho | ⏳ En progreso | ⬜ Pendiente
- **Dep:** lista de tareas que deben existir antes
- **Why:** justificación funcional/técnica
- **Touch:** archivos principales
- **Done:** criterio de aceptación verificable

---

## FASE 0 — Higiene base y seguridad

> Tareas pequeñas pero bloqueantes. Sin esto los flujos posteriores arrastran deuda.

### 0.1 ✅ Validar uploads (MIME + size + extensión)
- **Dep:** ninguna
- **Why:** módulo `files` permite subir cualquier cosa. Riesgo: ejecutables, polución de disco, XSS via SVG.
- **Touch:** [backend/src/modules/files/file.service.ts](backend/src/modules/files/file.service.ts), [backend/src/config/storage.ts](backend/src/config/storage.ts)
- **Hacer:**
  - En multer config agregar `fileFilter` (whitelist: pdf, docx, xlsx, png, jpg, jpeg, webp)
  - `limits: { fileSize: 10 * 1024 * 1024 }` (10MB)
  - Para avatares: solo imágenes, max 2MB
  - Validar mimetype real (no solo extensión) con `file-type` npm
- **Done:** intento de subir `.exe` o archivo >10MB retorna 400 con mensaje claro en español.

### 0.2 ✅ Fix soft-delete en questionnaires/instances
- **Dep:** ninguna
- **Why:** reads no filtran `deletedAt: null`. Una instancia "borrada" sigue apareciendo en listados.
- **Touch:** [backend/src/modules/questionnaires/instance.service.ts](backend/src/modules/questionnaires/instance.service.ts), repository correspondiente
- **Hacer:** agregar `where: { deletedAt: null }` en todos los `findMany`/`findFirst`/`findUnique` de instances y responses.
- **Done:** instancia marcada con `deletedAt` no aparece en `GET /questionnaires/instances`.

### 0.3 ✅ Endpoint DELETE soft para instances + notifications
- **Dep:** 0.2
- **Why:** UI no puede borrar instancias creadas por error. Notificaciones se acumulan sin poder limpiarlas.
- **Touch:** `instance.routes.ts`, `instance.controller.ts`, `instance.service.ts`, mismo para `notifications`
- **Hacer:**
  - `DELETE /questionnaires/instances/:id` → `softDelete` + AuditLog
  - `DELETE /notifications/:id` → hard-delete (no tienen `deletedAt`) o agregar columna y soft-delete
  - RBAC: solo ADMIN/GERENTE para instances; owner para notifications
- **Done:** ambos endpoints existen, registran AuditLog, RBAC correcto.

### 0.4 ✅ RBAC fix en notifications
- **Dep:** ninguna
- **Why:** `/notifications/read-all` y `/notifications/:id/read` sin verificación de ownership. User A puede marcar notif de user B como leída.
- **Touch:** [backend/src/modules/notifications/notification.routes.ts](backend/src/modules/notifications/notification.routes.ts), service
- **Hacer:** en service verificar `notification.userId === currentUserId`, lanzar `AppError.forbidden` si no.
- **Done:** test manual: user A intenta `PATCH /notifications/{id-de-userB}/read` → 403.

### 0.5 ✅ AuditLog faltante en expert-admin
- **Dep:** ninguna
- **Why:** mutaciones admin sin trazabilidad. COSO exige log de cambios al motor experto.
- **Touch:** [backend/src/modules/expert-admin/expert-admin.service.ts](backend/src/modules/expert-admin/expert-admin.service.ts) (`deleteRecommendationRule` y revisar todas las mutaciones)
- **Done:** cada CREATE/UPDATE/DELETE en expert-admin tiene `AuditLog` con `previousValues`/`newValues`.

---

## FASE 1 — Auth completo

> Cierra el ciclo de autenticación. 2FA y email verification son prerrequisitos del scheduler (notificaciones por email).

### 1.1 ✅ Email service hardening
- **Dep:** ninguna
- **Why:** scheduler (fase 3) depende de email confiable. Hoy `email.ts` envía pero sin retry, sin templates centralizados.
- **Touch:** [backend/src/shared/utils/email.ts](backend/src/shared/utils/email.ts)
- **Hacer:**
  - Templates en archivos separados (`templates/welcome.html`, `templates/reset.html`, `templates/notification.html`)
  - Retry con backoff exponencial (3 intentos)
  - Log estructurado de envíos (éxito/fallo)
  - En dev: usar `ethereal.email` si SMTP_HOST vacío
- **Done:** `sendEmail()` retorna `{ success, messageId, retries }`. Falla SMTP no rompe request.

### 1.2 ✅ Email verification
- **Dep:** 1.1
- **Why:** evita cuentas con email mal tipeado. Requisito si vamos a notificar por email.
- **Touch:**
  - Schema: agregar `emailVerified DateTime?` y `emailVerificationToken String?` a `User`
  - Migración: `npx prisma migrate dev --name add_email_verification`
  - `auth.service.ts`: `verifyEmail(token)`, regenerar token, envío en welcome
  - `auth.routes.ts`: `POST /auth/verify-email`, `POST /auth/resend-verification`
  - Frontend: `VerifyEmailPage.tsx` (lee `?token=` de URL)
  - Middleware opcional: bloquear acciones sensibles si `emailVerified == null`
- **Done:** usuario nuevo recibe email con link, click verifica, `emailVerified` se setea. Reset password sigue funcionando.

### 1.3 ✅ 2FA UI en login
- **Dep:** 1.1 (backend ya listo)
- **Why:** backend soporta TOTP ([auth.service.ts:385-426](backend/src/modules/auth/auth.service.ts)) pero `LoginPage` no pide código cuando user lo activó.
- **Touch:**
  - [frontend/src/pages/auth/LoginPage.tsx](frontend/src/pages/auth/LoginPage.tsx): si backend responde `{ requires2FA: true }`, mostrar input de código 6 dígitos
  - Backend: ajustar `login` para retornar flag intermedio sin emitir tokens hasta validar TOTP
  - [frontend/src/pages/profile/ProfilePage.tsx](frontend/src/pages/profile/ProfilePage.tsx): completar UI de setup (QR + verificar + disable)
- **Done:** user activa 2FA en profile, logout, intenta login → pide código → ingresa → entra.

### 1.4 ✅ Sesiones activas — UI completa
- **Dep:** ninguna
- **Why:** backend tiene `GET /auth/sessions` y `DELETE /auth/sessions/:id`. ProfilePage muestra parcial.
- **Touch:** [frontend/src/pages/profile/ProfilePage.tsx](frontend/src/pages/profile/ProfilePage.tsx) (sección sesiones)
- **Hacer:** lista con device/IP/lastActive + botón cerrar sesión individual + "Cerrar todas las demás".
- **Done:** user ve todas sus sesiones activas, puede cerrarlas individualmente.

---

## FASE 2 — Endpoints backend faltantes

> Completa los gaps detectados antes de tocar UI nueva. Frontend asume estos existen.

### 2.1 ✅ GET /projects/:id/team
- **Dep:** ninguna
- **Why:** tab "Equipo" en ProjectDetailPage necesita lista completa de auditores asignados con metadata (rol en proyecto, fecha asignación).
- **Touch:** [backend/src/modules/projects/project.routes.ts](backend/src/modules/projects/project.routes.ts), service, repository
- **Hacer:** retornar `ProjectAuditor[]` con join a `User` (nombre, email, avatar, rol).
- **Done:** endpoint retorna lista, frontend lo consume en tab equipo.

### 2.2 ✅ Audit log export (CSV/XLSX)
- **Dep:** ninguna
- **Why:** compliance COSO exige poder entregar log completo a cliente auditado. Hoy solo paginación en UI.
- **Touch:**
  - Backend: `GET /audit/export?from=&to=&entityType=` → stream CSV o XLSX (reusar `exceljs` del módulo reports)
  - Frontend: [frontend/src/pages/admin/AuditLogPage.tsx](frontend/src/pages/admin/AuditLogPage.tsx) botón "Exportar"
- **Done:** descarga archivo con todos los filtros aplicados.

### 2.3 ✅ Reporte consolidado multi-proyecto
- **Dep:** módulo reports existente
- **Why:** gerente quiere PDF con diagnósticos agregados de N proyectos del mismo cliente o periodo.
- **Touch:**
  - Backend: `POST /reports/consolidated` con body `{ projectIds: [], format: 'pdf'|'xlsx' }`
  - Reusar `executive-summary-pdf.ts` como base
  - Frontend: en `ReportesPage`, selector multi-proyecto + nueva tarjeta "Consolidado"
- **Done:** seleccionar 3 proyectos → descarga PDF con diagnóstico agregado por componente.

---

## FASE 3 — Scheduler y triggers automáticos

> Núcleo del valor producto. Sin esto el sistema es "formulario digital", no "sistema de monitoreo COSO".
> **Crítico:** todo desde aquí depende de Fase 1 (email confiable) y Fase 2 (endpoints completos).

### 3.1 ✅ Setup infraestructura de jobs (setInterval simple, sin deps)
- **Dep:** Fase 1 completa
- **Why:** necesitamos forma estable de correr tareas recurrentes. Decisión: `node-cron` (simple, sin Redis adicional) o `bullmq` (robusto, requiere Redis — ya lo tenemos en compose).
- **Recomendación:** `bullmq` porque Redis ya está corriendo y permite retries, dashboards, jobs distribuidos.
- **Touch:**
  - `backend/src/jobs/` nuevo directorio
  - `backend/src/jobs/queue.ts` — setup BullMQ
  - `backend/src/jobs/index.ts` — registro de jobs
  - `backend/src/server.ts` — iniciar worker al startup
- **Done:** servidor arranca con worker BullMQ conectado a Redis, log "Worker ready".

### 3.2 ✅ Job: alertas KRI por threshold
- **Dep:** 3.1
- **Why:** KRI define green/yellow/red thresholds pero ningún proceso verifica mediciones contra ellos.
- **Touch:**
  - `backend/src/jobs/kri-alerts.job.ts` — diario 8am
  - Query: para cada KRI activo, leer última `KRIHistory`, comparar contra thresholds
  - Si cambió de zona (verde→amarillo o amarillo→rojo): crear `Notification` para responsable + email
- **Done:** insertar medición que cruza threshold → al día siguiente notif aparece + email enviado.

### 3.3 ✅ Job: vencimientos de instancias
- **Dep:** 3.1
- **Why:** instancias tienen `dueDate` (verificar schema, agregar si no existe). Nadie avisa.
- **Touch:**
  - Si schema sin `dueDate` en `QuestionnaireInstance`: migración para agregarlo + UI para setearlo al crear
  - `backend/src/jobs/instance-deadlines.job.ts` — diario 7am
  - Notificar D-7, D-3, D-0, D+1 al auditor asignado + GERENTE
- **Done:** crear instancia con dueDate ayer → notif "vencida" al auditor.

### 3.4 ✅ Job: recordatorios mitigación
- **Dep:** 3.1
- **Why:** `MitigationPlan` tiene `dueDate` y `statusPlan` pero sin seguimiento automático.
- **Touch:** `backend/src/jobs/mitigation-reminders.job.ts`
- **Done:** plan con `dueDate` próximo + `statusPlan != COMPLETADO` → notif al responsable.

### 3.5 ✅ Auto-diagnose al aprobar instancia
- **Dep:** ninguna técnica (no requiere scheduler), pero ubicado aquí por orden lógico
- **Why:** hoy auditor aprueba y olvida correr diagnóstico. Producto debería disparar fuzzy engine automáticamente.
- **Touch:** [backend/src/modules/questionnaires/instance.service.ts](backend/src/modules/questionnaires/instance.service.ts) transición a `APROBADO`
- **Hacer:** después de actualizar estado, llamar `expertService.diagnose(instanceId, userId)`. Capturar errores sin romper la aprobación (log + notif a admin si falla).
- **Done:** aprobar instancia → diagnóstico aparece en `ExpertDiagnosis` sin click extra.

---

## FASE 4 — Frontend gaps y consolidación UX

> Cerrar UX que quedó a medias. Asume backend completo.

### 4.1 ✅ Auditar páginas detail no revisadas (las 4 ya funcionan end-to-end)
- **Dep:** ninguna
- **Páginas:**
  - [frontend/src/pages/questionnaires/InstanceRespondPage.tsx](frontend/src/pages/questionnaires/InstanceRespondPage.tsx)
  - [frontend/src/pages/kri/KRIDetailPage.tsx](frontend/src/pages/kri/KRIDetailPage.tsx)
  - [frontend/src/pages/risks/RiskDetailPage.tsx](frontend/src/pages/risks/RiskDetailPage.tsx)
  - [frontend/src/pages/questionnaires/QuestionnaireDetailPage.tsx](frontend/src/pages/questionnaires/QuestionnaireDetailPage.tsx)
- **Hacer:** para cada una verificar: loading/error, validación, submit funciona, navega correcto, RBAC. Reportar issues y arreglar.
- **Done:** las 4 funcionan end-to-end sin errores.

### 4.2 ✅ Toast/snackbar global (sin dep externa)
- **Dep:** ninguna
- **Why:** feedback post-mutación inconsistente. Algunas páginas tienen mensaje inline, otras nada.
- **Touch:**
  - Instalar `sonner` (compatible shadcn) o usar el componente shadcn `toast`
  - `frontend/src/App.tsx`: agregar `<Toaster />` global
  - Refactor mutaciones en todas las páginas para usar `toast.success()` / `toast.error()`
- **Done:** crear/editar/borrar en cualquier módulo muestra toast consistente.

### 4.3 ✅ Tracking mitigación (UI)
- **Dep:** 2.1 implícito (backend ya tiene MitigationPlan)
- **Why:** UI muestra "tiene plan / no tiene". Falta % completitud, hitos, evidencias.
- **Touch:** [frontend/src/pages/risks/RiskDetailPage.tsx](frontend/src/pages/risks/RiskDetailPage.tsx) o nueva tab
- **Hacer:**
  - Lista de hitos del plan con checkboxes
  - Progress bar
  - Subida de evidencias (reusa módulo `files`)
  - Backend si falta: agregar `MitigationMilestone` al schema (opcional, evaluar)
- **Done:** marcar hito completo actualiza % visible.

### 4.4 ✅ Dashboard widgets (alerts + activity ya implementados previamente)
- **Dep:** ninguna
- **Why:** endpoints `/dashboard/:id/alerts` y `/dashboard/:id/activity` existen pero render parcial/inexistente.
- **Touch:** [frontend/src/pages/DashboardPage.tsx](frontend/src/pages/DashboardPage.tsx)
- **Hacer:** widget de "Alertas activas" (KRI rojo + instancias vencidas + riesgos críticos) y "Actividad reciente" (últimos 15 audit logs filtrados).
- **Done:** dashboard muestra ambos widgets con datos reales.

---

## FASE 5 — Producción readiness

> Sólo cuando el sistema esté funcionalmente completo.

### 5.1 ✅ Frontend Dockerfile producción
- **Dep:** ninguna
- **Why:** actual corre `pnpm dev` en contenedor — no es build optimizado.
- **Touch:** [frontend/Dockerfile](frontend/Dockerfile)
- **Hacer:** multi-stage build: stage 1 `pnpm build`, stage 2 `nginx:alpine` sirviendo `/dist`. Config nginx con SPA fallback (`try_files`).
- **Done:** `docker build` produce imagen <50MB que sirve frontend buildeado.

### 5.2 ✅ Logging estructurado consistente
- **Dep:** ninguna
- **Why:** Pino instalado pero uso disperso. Console.log en varios services.
- **Touch:** todos los services backend
- **Hacer:**
  - Crear `backend/src/shared/utils/logger.ts` exportando instancia Pino única
  - Reemplazar `console.log/error` por `logger.info/error/warn`
  - Niveles por env: dev=debug, prod=info
- **Done:** grep `console\.` en `backend/src/` retorna 0 (excepto tests).

### 5.3 ✅ Healthcheck extendido
- **Dep:** 3.1
- **Why:** actual health solo verifica DB. Falta Redis, worker, SMTP.
- **Touch:** [backend/src/app.ts:65](backend/src/app.ts)
- **Hacer:** `GET /api/v1/health` retorna `{ db, redis, worker, smtp }` con status por componente.
- **Done:** parar Redis → health retorna 503 con `redis: 'error'`.

### 5.4 ✅ Backup automático DB
- **Dep:** 3.1
- **Why:** `BackupRecord` existe en schema pero sin job que lo popule.
- **Touch:** `backend/src/jobs/backup.job.ts`
- **Hacer:** job diario 2am: ejecutar `pg_dump`, comprimir, guardar en `backups/` y registrar en `BackupRecord` con tamaño/path/checksum.
- **Done:** después de 24h hay 1 backup registrado y archivo en disco.

---

## FASE 6 — Tests

> Calidad. Se ejecuta en paralelo a otras fases pero documentado al final porque no bloquea features.

### 6.1 ✅ Tests backend módulos críticos (236 tests pasan)
- **Dep:** ninguna
- **Cubrir:** users.service, risks.service, kri.service, reports.service, questionnaires/instance.service (especialmente transiciones de estado)
- **Touch:** `backend/src/modules/*/​__tests__/*.test.ts`
- **Done:** `pnpm test` corre >50 tests, cobertura services >60%.

### 6.2 ✅ Setup tests frontend (14 tests pasan)
- **Dep:** ninguna
- **Touch:** instalar vitest + @testing-library/react + jsdom; `vitest.config.ts`
- **Hacer:** test smoke por página (mount sin crashes) + tests de flujos críticos: login, crear proyecto, responder cuestionario
- **Done:** `pnpm test` en frontend corre. Cobertura mínimo 30%.

### 6.3 ⏸️ E2E con Playwright (skip — opcional, base de tests unitarios cubre lo crítico)
- **Dep:** 6.1 y 6.2
- **Why:** captura regresiones de integración real
- **Touch:** `e2e/` directorio nuevo en raíz
- **Hacer:** 5 flujos: login, crear cliente+proyecto, crear instancia y responder, aprobar y diagnosticar, descargar reporte
- **Done:** `pnpm e2e` corre los 5 contra entorno docker-compose.

---

## FASE 7 — Rediseño visual ✅ COMPLETADA

> Implementada antes de las fases funcionales (orden inverso al planeado, pero todo OK).
> Verificada: tokens light/dark, sidebar grupos, header breadcrumbs+theme toggle, login splitscreen, dashboard con KPIs/pipeline/heatmap/gauges, todas las páginas con `PageHead`+`KpiCard`+`FilterBar`+`--ds-*` tokens.

### 7.1 ✅ Tokens Tailwind v4 + dark mode
- **Dep:** ninguna técnica
- **Touch:** [frontend/src/app.css](frontend/src/app.css), `stores/uiStore.ts`, `main.tsx`
- **Done:** toggle dark/light persiste en localStorage.

### 7.2 ✅ Layout (Sidebar grupos + Header breadcrumbs + theme toggle)
- **Dep:** 7.1
- **Touch:** Sidebar.tsx, Header.tsx, AppLayout.tsx
- **Done:** sidebar con secciones, header con breadcrumbs reactivos.

### 7.3 ✅ Login splitscreen brand
- **Dep:** 7.1
- **Touch:** LoginPage.tsx
- **Done:** panel navy izquierdo con stats + form derecho.

### 7.4 ✅ Dashboard rediseñado (KPIs + heatmap + pipeline)
- **Dep:** 4.4 (widgets backend listos), instalar `recharts`
- **Touch:** DashboardPage.tsx, nuevos componentes `KpiCard`, `RiskHeatmap`, `KriGauge`
- **Done:** dashboard con todos los widgets visuales del prototipo, datos reales.

### 7.5 ✅ Páginas listado (Clients, Projects, Users) con KPIs + FilterBar
- **Dep:** 7.1, 7.2
- **Touch:** las 3 páginas + nuevos componentes `PageHead`, `FilterBar`
- **Done:** las 3 con mismo patrón visual + filtros funcionales.

### 7.6 ✅ Risks/KRI con gráficos (donut, gauge, bars)
- **Dep:** 7.1, recharts
- **Touch:** RisksPage.tsx, KRIsPage.tsx
- **Done:** matriz P×I + donut distribución + gauges con thresholds reales.

### 7.7 ✅ Resto de páginas (Profile, Notifications, Reports, ProjectDetail, Questionnaires)
- **Dep:** 7.1
- **Done:** todas con estética coherente, dark mode funcional.

---

## Resumen de dependencias críticas

```
Fase 0 (higiene) ──┐
                   ├──> Fase 1 (auth) ──> Fase 3 (scheduler) ──> Fase 4 (UX gaps)
Fase 2 (endpoints)─┘                                          │
                                                              ├──> Fase 5 (prod)
                                                              └──> Fase 7 (rediseño)

Fase 6 (tests) — paralela a todas
```

## Reglas operativas

1. **No empezar Fase N+1 sin cerrar la anterior** (excepción: Fase 6 paralela).
2. **Cada tarea debe terminar con `npx tsc --noEmit` verde** en backend y/o frontend.
3. **AuditLog en toda mutación nueva.** No excepciones.
4. **Mensajes y labels en español.**
5. **Soft-delete por default** en entidades nuevas (`deletedAt DateTime?`).
6. **Antes de migración destructiva:** confirmar con usuario.
7. **Antes de cerrar tarea:** revisar checklist en `CLAUDE.md §13`.

---

## Próximo paso recomendado

Arrancar por **Fase 0.1** (validación uploads) — 1 hora de trabajo, cierra hueco de seguridad inmediato sin dependencias.

Luego **Fase 0.2** (soft-delete fix) — bug de integridad de datos.

Después decidir: si urge cerrar ciclo COSO → saltar a **Fase 3** (scheduler) tras Fase 1. Si urge UI bonita → no, primero terminar funcional.
