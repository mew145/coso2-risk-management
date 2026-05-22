# PRODUCTION HARDENING — Delta Consult COSO II

> Continuación del [ROADMAP.md](ROADMAP.md). Fases 0-7 cerraron funcionalidad base. Estas fases (8-15) llevan el sistema de **MVP funcional** a **deployment empresarial 24/7**.

**Origen:** Auditoría exhaustiva con 5 agentes especializados (seguridad, frontend UX, performance, funcionalidad real, operabilidad). 44 gaps identificados.

**Convenciones:** Igual que ROADMAP — ✅/⏳/⬜, **Dep**/**Why**/**Touch**/**Hacer**/**Done**.

**Estimación total:** ~5 días para production-ready, 7-10 días para enterprise-grade.

---

## FASE 8 — Bloqueantes de seguridad (deploy peligroso sin esto)

> Fixes **must-have** antes de cualquier deploy real. Sin esto el sistema es vulnerable a ataques básicos o leakea datos entre tenants.

### 8.1 ✅ Rotar secretos JWT + OAuth + .env.example

- **Dep:** ninguna
- **Why:** `backend/.env` actualmente tiene `JWT_SECRET=cambiar_en_produccion_usar_valor_seguro` y Google OAuth secrets hardcodeados. Si el repo se filtra → cuentas comprometidas.
- **Touch:** `backend/.env`, `backend/.env.example`, `docker-compose.prod.yml`
- **Hacer:**
  - Generar secretos: `openssl rand -base64 64` para `JWT_SECRET`, `JWT_REFRESH_SECRET`
  - Rotar Google OAuth credentials en Google Cloud Console
  - Crear `.env.example` completo (todas vars de `env.ts` con descripción + ejemplo prod)
  - Verificar `.gitignore` excluye `.env`
  - Documentar uso de Vault/Secret Manager en prod (referencia, no implementar)
- **Done:** `.env.example` tiene 30+ vars documentadas; secretos en `.env` son aleatorios ≥32 chars.

### 8.2 ✅ Body parser size limit

- **Dep:** ninguna
- **Why:** [app.ts:55](backend/src/app.ts#L55) usa `express.json()` sin limit. Payload bomb posible (100MB JSON = OOM).
- **Touch:** [backend/src/app.ts](backend/src/app.ts)
- **Hacer:**
  ```ts
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  ```
- **Done:** POST con body >1mb retorna 413.

### 8.3 ✅ Email normalization en login y DTOs

- **Dep:** ninguna
- **Why:** [auth.repository.ts:4-5](backend/src/modules/auth/auth.repository.ts) busca user por email sin `toLowerCase().trim()`. Permite cuentas duplicadas `Test@X.com` ≠ `test@x.com` → bypass posible.
- **Touch:** `auth.service.ts` (login + register), `auth.dto.ts`, `user.dto.ts`, `client.dto.ts`
- **Hacer:**
  - Zod transform en email fields: `z.string().email().toLowerCase().trim()`
  - Aplicar a: LoginDto, ResetPasswordRequestDto, InviteUserDto, CreateUserDto, UpdateProfileDto, CreateClientDto
  - Backend `auth.service.login` también normalizar antes de query
- **Done:** Login con `TEST@X.COM` y `test@x.com` mapean al mismo user.

### 8.4 ✅ Strings DTO con `max()` (anti-DoS)

- **Dep:** ninguna
- **Why:** `client.dto.ts:6,8,9` (address, sector, contactPerson, phone), `kri.dto.ts:11` (unit), `instance.dto.ts:18-19` (workPaperRef, doneBy) sin `.max()`. Buffer flood = DoS.
- **Touch:** todos los DTOs en `backend/src/modules/**/*.dto.ts`
- **Hacer:**
  - Auditar TODO string opcional/required en DTOs
  - Agregar `.max(N)` apropiado: short fields `255`, descripciones `2000`, blobs grandes `10000`
  - Phone: `.max(20)`, NIT: `.length(10)`, names: `.max(200)`
- **Done:** Enviar string 10KB en cualquier field → 400 con mensaje claro.

### 8.5 ✅ IDOR fix: tenancy checks en GET /:id

- **Dep:** ninguna
- **Why:** Auditor del proyecto A puede leer proyecto B haciendo `GET /projects/<id-B>`. Mismo para files, risks, KRIs, instances.
- **Touch:**
  - [backend/src/modules/projects/project.service.ts](backend/src/modules/projects/project.service.ts) (`findById`)
  - [backend/src/modules/files/file.service.ts](backend/src/modules/files/file.service.ts) (`getFileForDownload`, `listFiles`)
  - [backend/src/modules/risks/risk.service.ts](backend/src/modules/risks/risk.service.ts) (`findById`)
  - [backend/src/modules/kri/kri.service.ts](backend/src/modules/kri/kri.service.ts) (`findById`)
  - [backend/src/modules/questionnaires/instance.service.ts](backend/src/modules/questionnaires/instance.service.ts) (`getInstanceDetail`)
- **Hacer:**
  - Cambiar firma: `findById(id, userId, role)`. Si role es ADMIN/GERENTE → acceso total. Si AUDITOR/CONSULTOR → verificar `project.auditorIds.includes(userId) || project.managerId === userId || project.supervisorId === userId`.
  - Crear helper `assertProjectAccess(projectId, userId, role)` reutilizable
- **Done:** Auditor de proyecto A → `GET /projects/<id-B>` retorna 403.

### 8.6 ✅ Rate limiting por endpoint sensible

- **Dep:** ninguna
- **Why:** [rateLimiter.middleware.ts](backend/src/middleware/rateLimiter.middleware.ts) global 100 req/min permite brute force lento. Login no tiene límite específico.
- **Touch:** `backend/src/middleware/rateLimiter.middleware.ts`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/modules/files/file.routes.ts`
- **Hacer:**
  - `loginLimiter`: 5 intentos/min por IP
  - `passwordResetLimiter`: 3 intentos/min por IP
  - `uploadLimiter`: 10 uploads/min por user
  - `reportLimiter`: 5 reports/min por user (reports son pesados)
  - Considerar Redis store si multi-instance
- **Done:** 6° login attempt en 1min → 429.

### 8.7 ✅ 401 interceptor limpia authStore

- **Dep:** ninguna
- **Why:** [frontend/src/lib/api.ts:40-44](frontend/src/lib/api.ts#L40) limpia localStorage pero authStore sigue con `user` y `isAuthenticated=true`. UI muestra datos del usuario tras sesión inválida.
- **Touch:** `frontend/src/lib/api.ts`
- **Hacer:**
  ```ts
  // En interceptor de 401 (después de fallar refresh)
  useAuthStore.getState().clearAuth();
  window.location.href = '/login';
  ```
- **Done:** Token expirado y refresh falla → app redirige a /login + estado limpio.

### 8.8 ✅ Confirmación delete UI (todas ya tenían inline + ConfirmDialog reusable creado)

- **Dep:** ninguna
- **Why:** Clients/Projects/Risks/KRIs pages permiten eliminar sin modal de confirmación. RiskDetailPage sí tiene. Inconsistente.
- **Touch:** Todas las páginas con delete: `ClientsPage.tsx`, `ProjectsPage.tsx`, `RisksPage.tsx`, `KRIsPage.tsx`, `UsersPage.tsx`, `InstancesPage.tsx`
- **Hacer:**
  - Crear componente reutilizable `frontend/src/components/ui/ConfirmDialog.tsx` con título, mensaje, botón confirm destructive + cancel
  - Refactor todas las páginas para abrir confirm antes de delete
  - Toast tras éxito (ya implementado en Fase 4)
- **Done:** Click "eliminar" → modal con "¿Está seguro?" → confirmar ejecuta.

---

## FASE 9 — Performance y escalabilidad

> Sin esto, sistema cae con 50+ usuarios concurrentes. OOM, timeouts, WebSocket fragmentado.

### 9.1 ✅ Reports con cap pre-flight + groupBy aggregations

- **Dep:** ninguna
- **Why:** [report.service.ts:141,258,267,425,433](backend/src/modules/reports/report.service.ts) cargan 1000 riesgos + 500 KRIs por proyecto en memoria. Consolidado 20 proyectos = 30K rows. OOM con 50 usuarios.
- **Touch:** `backend/src/modules/reports/report.service.ts`
- **Hacer:**
  - Loop con cursor: `while (cursor) { fetch 100, process, cursor=last.id }`
  - Streaming a ExcelJS/PDFKit row-by-row, NO `.writeBuffer()` al final
  - Max 5000 items por reporte; si excede → mensaje "use filtros"
- **Done:** Reporte de proyecto con 10K riesgos genera sin spike de memoria >200MB.

### 9.2 ✅ Auto-diagnose con queue asíncrona (BullMQ)

- **Dep:** ninguna técnica, pero requiere ioredis ya instalado
- **Why:** [instance.service.ts](backend/src/modules/questionnaires/instance.service.ts) `_autoDiagnose` es `void fire-and-forget` síncrono. Bloquea request thread 0.5-2s. 100 users = thread pool exhausto.
- **Touch:**
  - Instalar `bullmq`
  - Crear `backend/src/jobs/queue.ts` con BullMQ queue + worker
  - `backend/src/jobs/diagnose.worker.ts` — handler que llama `expertService.computeDiagnosis`
  - Refactor `instance.service._autoDiagnose` → enqueue job
- **Hacer:**
  - Worker con `concurrency: 3`, retry 3x con backoff
  - Notificar en éxito/fallo del job
  - Dashboard BullMQ opcional (admin debug)
- **Done:** Aprobar instancia retorna en <200ms; diagnóstico aparece en 5-30s en background.

### 9.3 ✅ Socket.IO con Redis adapter (multi-instance)

- **Dep:** ninguna
- **Why:** [websocket/socket.ts](backend/src/websocket/socket.ts) single-node. Si deploy con 2+ instancias backend → notificaciones rotas (user A en server 1 no recibe broadcast de server 2).
- **Touch:** `backend/src/websocket/socket.ts`
- **Hacer:**
  - Instalar `@socket.io/redis-adapter`
  - ```ts
    const pubClient = getRedisClient();
    const subClient = pubClient.duplicate();
    io.adapter(createAdapter(pubClient, subClient));
    ```
- **Done:** 2 instancias backend + load balancer → emit en server A llega a cliente en server B.

### 9.4 ✅ Dashboard cache con Redis

- **Dep:** ninguna
- **Why:** [dashboard.service.ts](backend/src/modules/dashboard/dashboard.service.ts) recalcula `getSummary/getRadar/getHeatmap` en cada request. Redis conectado pero NUNCA usado para cache. 100 usuarios = 100 queries/s repetidas.
- **Touch:** `backend/src/modules/dashboard/dashboard.service.ts`, crear `backend/src/shared/utils/cache.ts`
- **Hacer:**
  - Helper genérico `cached<T>(key, ttlSec, fetcher)`: leer Redis, miss → fetcher → set
  - Aplicar a: dashboard summary (TTL 5min), radar (TTL 10min), heatmap (TTL 5min)
  - Invalidar cache al mutar (al crear risk/kri/instance del proyecto)
- **Done:** Refresh dashboard 10 veces → DB query solo 1. CPU sube <10% bajo carga.

### 9.5 ✅ Composite indexes en queries frecuentes

- **Dep:** ninguna
- **Why:** Queries con WHERE compuesto (`projectId + deletedAt`, `projectId + status + deletedAt`) hacen full scan en tablas grandes (>10K rows).
- **Touch:** `backend/prisma/schema.prisma` + migración
- **Hacer:** agregar `@@index` compuestos:
  - `Risk`: `@@index([projectId, deletedAt])`, `@@index([projectId, riskLevel, deletedAt])`
  - `KRI`: `@@index([projectId, isActive, deletedAt])`
  - `QuestionnaireInstance`: `@@index([projectId, status, deletedAt])`
  - `AuditLog`: `@@index([userId, createdAt])`, `@@index([entityType, entityId, createdAt])`
  - Migración manual `add_performance_indexes` con CREATE INDEX CONCURRENTLY (no bloquea writes en prod)
- **Done:** EXPLAIN ANALYZE en queries dashboard <10ms con 100K rows.

### 9.6 ✅ Audit log export streaming

- **Dep:** ninguna
- **Why:** [audit.service.ts](backend/src/modules/audit/audit.service.ts) export carga 10K rows + construye ExcelJS en memoria. OOM con 5 exports simultáneos.
- **Touch:** `backend/src/modules/audit/audit.service.ts`, `audit.controller.ts`
- **Hacer:**
  - Usar `Workbook().xlsx.writeStream(res)` directo (ExcelJS soporta streaming)
  - Para CSV: write headers, luego cursor pagination escribiendo line-by-line a res
- **Done:** Export 50K logs → memoria pico <100MB.

### 9.7 ✅ PDF generation streaming (diagnosis)

- **Dep:** ninguna
- **Why:** PDFKit `chunks.push` + `Buffer.concat` mantiene PDF completo en RAM hasta `end`.
- **Touch:** `backend/src/modules/reports/renderers/*-pdf.ts`, `report.controller.ts`
- **Hacer:**
  - Cambiar firma renderer: recibe `res: Response`, pipe directo
  - `doc.pipe(res)` en lugar de buffer
  - AuditLog write antes de start; filename via header al inicio
- **Done:** PDF 100 páginas → memoria pico <50MB.

---

## FASE 10 — Hardening de autenticación

> Cierra edge cases del flujo auth. Compliance + UX defensiva.

### 10.1 ✅ Reset password con transacción atómica

- **Dep:** ninguna
- **Why:** [auth.service.ts:332](backend/src/modules/auth/auth.service.ts#L332) busca token + marca usado en queries separadas. Race condition: dos requests simultáneos consumen mismo token.
- **Touch:** `backend/src/modules/auth/auth.service.ts`
- **Hacer:**
  ```ts
  await prisma.$transaction(async (tx) => {
    const token = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!token || token.usedAt) throw AppError.badRequest('...');
    await tx.passwordResetToken.update({ where: { id: token.id }, data: { usedAt: new Date() } });
    await tx.user.update({ where: { id: token.userId }, data: { passwordHash } });
  });
  ```
- **Done:** Disparar reset 2x simultáneo → solo 1 cambia password.

### 10.2 ✅ Invalidar sesiones al cambiar password

- **Dep:** ninguna
- **Why:** Cambiar password no revoca JWTs activos. Token sigue válido 15min en caché del atacante.
- **Touch:** `backend/src/modules/auth/auth.service.ts` (`changePassword`, `resetPassword`)
- **Hacer:**
  ```ts
  // Al final de changePassword/resetPassword:
  await prisma.session.deleteMany({ where: { userId } });
  ```
  - Frontend: tras change-password exitoso, hacer logout + redirect login
- **Done:** Cambiar password → todas las sesiones JWT pierden validez en próximo refresh.

### 10.3 ✅ 2FA backup codes

- **Dep:** ninguna
- **Why:** User pierde dispositivo TOTP → cuenta locked permanentemente. Estándar empresarial: 8-10 códigos one-time como fallback.
- **Touch:**
  - Schema: agregar tabla `TotpBackupCode { id, userId, codeHash, usedAt }`
  - Migración
  - `auth.service.ts`: al `enableTotp`, generar 10 codes random, hash con bcrypt, retornar plain al user (mostrar 1 vez)
  - Login flow: si user falla TOTP code → intentar como backup code
  - Endpoint `POST /auth/totp/regenerate-backup-codes`
  - UI ProfilePage: sección "códigos de recuperación" con descarga txt
- **Done:** User activa 2FA → recibe 10 codes. Loguea con backup code → consume uno. Re-genera si quedan <3.

### 10.4 ✅ Validación NIT Bolivia (backend hecho en 8.4; frontend pendiente)

- **Dep:** ninguna
- **Why:** `ClientsPage.tsx:21-29` y `client.dto.ts` aceptan cualquier string como NIT. Formato Bolivia: 10 dígitos numéricos.
- **Touch:** `backend/src/modules/projects/client.dto.ts`, `frontend/src/lib/validators.ts`
- **Hacer:**
  - Backend zod: `nit: z.string().regex(/^\d{7,12}$/, 'NIT debe ser 7-12 dígitos')`
  - Frontend mismo schema
  - Validar dígito verificador (algoritmo SIN Bolivia) — opcional, requiere lib
- **Done:** Crear cliente con `NIT=abc123` → 400 con mensaje claro.

### 10.5 ✅ Timing-safe email enumeration prevention

- **Dep:** ninguna
- **Why:** Login con email inexistente retorna error inmediato; existente con password mal hace bcrypt compare (100ms). Atacante mide tiempo → enumera usuarios.
- **Touch:** `backend/src/modules/auth/auth.service.ts` (login)
- **Hacer:**
  - Si user no existe, simular bcrypt comparison con hash dummy para igualar tiempo
  - `await bcrypt.compare(password, DUMMY_HASH)` antes de retornar 401
- **Done:** Tiempo de respuesta login con email inexistente ≈ tiempo con password mala.

---

## FASE 11 — Frontend hardening

> Validaciones cross-field, accesibilidad, race conditions.

### 11.1 ✅ Lock paginación contra doble-click

- **Dep:** ninguna
- **Why:** Doble-click rápido en "Siguiente" dispara 2 fetches concurrentes. UI flickea/inconsistente.
- **Touch:** `ClientsPage.tsx`, `ProjectsPage.tsx`, `RisksPage.tsx`, `KRIsPage.tsx`, `UsersPage.tsx`
- **Hacer:** state `paginating: boolean`, `disabled={paginating}` en botones, set true al click + false al fetch done.
- **Done:** Spam click "Siguiente" → solo 1 request.

### 11.2 ✅ Validaciones cross-field en forms

- **Dep:** ninguna
- **Why:** Backend valida `greenMax < yellowMax`, `startDate < endDate`, `deadline > today` pero frontend no. UX: usuario llena form → submit → error → corregir.
- **Touch:**
  - `KRIsPage.tsx` (create/edit modal): zod `.refine(d => d.greenMax < d.yellowMax)`
  - `ProjectsPage.tsx`: `.refine(d => d.evaluationPeriodStart < d.evaluationPeriodEnd)`
  - `RiskDetailPage.tsx` (mitigation form): `.refine(d => new Date(d.deadline) > new Date(), { message: 'Fecha debe ser futura' })`
  - `InstancesPage.tsx`: `.refine(d => new Date(d.dueDate) > new Date())`
- **Done:** Submit con cross-field inválido → error inline, no llega al backend.

### 11.3 ⏳ Accesibilidad (a11y) — SettingsPage form completo; resto pendiente sweep incremental

- **Dep:** ninguna
- **Why:** Inputs sin `aria-invalid`, modales sin focus trap inicial, selects sin labels. WCAG 2.1 AA es estándar empresarial.
- **Touch:** todos los modales, todos los inputs en forms
- **Hacer:**
  - Inputs: `aria-invalid={!!fieldErrors.X}`, `aria-describedby="X-error"`, error con `id="X-error"`
  - Modales: `useEffect(() => firstInputRef.current?.focus(), [])`
  - Focus trap: instalar `focus-trap-react` o usar Radix Dialog (shadcn ya lo tiene)
  - Selects: `<Label htmlFor=>` siempre
- **Done:** Auditoría con `axe-core` o Lighthouse a11y score ≥95.

### 11.4 ✅ SettingsPage password complexity full

- **Dep:** ninguna
- **Why:** [SettingsPage.tsx:50-53](frontend/src/pages/settings/SettingsPage.tsx#L50) solo valida length. Backend exige mayúsculas/minúsculas/números/especiales. Mismatch frustra usuario.
- **Touch:** `frontend/src/pages/settings/SettingsPage.tsx`
- **Hacer:** reusar `changePasswordSchema` de `lib/validators.ts` (ya tiene regex complejo) con indicador visual de reglas (como ProfilePage).
- **Done:** Password "abc" muestra checks rojos por cada regla incumplida.

### 11.5 ✅ Email trim/lowercase en frontend forms

- **Dep:** 8.3 (mismo concepto)
- **Why:** UI permite ingresar `Test@X.COM`. Backend normaliza pero el user ve mensajes inconsistentes.
- **Touch:** `frontend/src/lib/validators.ts`
- **Hacer:** schemas con `.transform(v => v.toLowerCase().trim())` en todos los email fields.
- **Done:** Form login con `TEST@X.com` envía `test@x.com`.

### 11.6 ✅ Cards placeholder "Próximamente" en ReportesPage

- **Dep:** ninguna
- **Why:** [ReportesPage.tsx:221-246](frontend/src/pages/reports/ReportesPage.tsx) muestra cards que parecen funcionales pero solo dicen "Seleccione un proyecto". Confunde.
- **Touch:** `frontend/src/pages/reports/ReportesPage.tsx`
- **Hacer:**
  - O bien: cards `disabled={true}` con opacity reducida y aria-disabled
  - O bien: ocultar cards si no hay proyecto seleccionado y mostrar mensaje único "Seleccione un proyecto para ver reportes disponibles"
- **Done:** UI no muestra cards aparentando funcionalidad inhabilitada.

---

## FASE 12 — Operabilidad producción

> Sin esto, el sistema funciona pero NO se opera en 24/7.

### 12.1 ✅ Graceful shutdown (SIGTERM)

- **Dep:** ninguna
- **Why:** [backend/src/index.ts](backend/src/index.ts) no captura SIGTERM. Docker `restart=always` mata container sin cleanup → conexiones DB colgando, jobs interrumpidos.
- **Touch:** `backend/src/index.ts`
- **Hacer:**
  ```ts
  async function shutdown(signal: string) {
    logger.info('graceful shutdown', { signal });
    stopScheduler();
    httpServer.close(() => logger.info('http closed'));
    await prisma.$disconnect();
    const redis = getRedisClient();
    await redis.quit();
    process.exit(0);
  }
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  ```
- **Done:** `docker stop coso2-backend` → logs muestran "graceful shutdown" + exit limpio.

### 12.2 ✅ Healthcheck backend en docker-compose

- **Dep:** Fase 5.3 ya completa
- **Why:** Postgres/Redis tienen healthcheck en compose. Backend no. Load balancer no detecta backend caído.
- **Touch:** `docker-compose.yml`, `docker-compose.prod.yml`
- **Hacer:**
  ```yaml
  backend:
    healthcheck:
      test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://localhost:3000/api/v1/health"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 30s
  ```
- **Done:** `docker compose ps` muestra backend `healthy`. LB lo usa.

### 12.3 ✅ Documentar backup restore procedure

- **Dep:** Fase 5.4 ya completa
- **Why:** Backup job genera `.sql.gz` pero NO hay procedimiento documentado para restore. RTO indefinido.
- **Touch:** crear `docs/BACKUP_RESTORE.md`
- **Hacer:** documento con:
  - Comando restore: `gunzip -c backup.sql.gz | docker exec -i coso2-postgres psql -U user -d db`
  - Pasos para restore parcial (single table)
  - RTO/RPO objetivos definidos
  - Checklist verificación post-restore (counts por tabla, smoke test)
  - Política off-site backup (S3, drive externo)
- **Done:** Ingeniero nuevo puede restaurar backup en <30min siguiendo el doc.

### 12.4 ✅ Resource limits en docker-compose

- **Dep:** ninguna
- **Why:** Sin limits, memory leak en backend = OOM host completo. Frontend nginx idem.
- **Touch:** `docker-compose.prod.yml`
- **Hacer:**
  ```yaml
  backend:
    deploy:
      resources:
        limits: { memory: 2G, cpus: '2' }
        reservations: { memory: 512M, cpus: '0.5' }
  frontend:
    deploy:
      resources:
        limits: { memory: 256M, cpus: '0.5' }
  postgres:
    deploy:
      resources:
        limits: { memory: 4G, cpus: '2' }
  ```
- **Done:** `docker stats` muestra límites aplicados.

### 12.5 ✅ Secret scan bloqueante en CI

- **Dep:** ninguna
- **Why:** `.github/workflows/ci.yml` corre TruffleHog pero solo loguea. PR con secrets se mergea igual.
- **Touch:** `.github/workflows/ci.yml`
- **Hacer:**
  - TruffleHog: `--fail` flag
  - Agregar pre-commit hook local con `git-secrets` o `detect-secrets`
- **Done:** PR con `JWT_SECRET=xyz` hardcoded en código → CI rojo.

### 12.6 ✅ Log centralization (json-file rotation; Loki/ELK ready)

- **Dep:** Fase 5.2 (logger estructurado JSON ya hecho)
- **Why:** Logs en stdout de container se pierden al reiniciar. Ops no puede buscar errores históricos.
- **Touch:** `docker-compose.prod.yml`, opcional: stack Loki+Grafana
- **Hacer:**
  - Opción A (simple): driver `json-file` con rotation `max-size=100m max-file=10`
  - Opción B (recomendado): añadir Loki + Promtail al compose prod o Datadog agent
  - Configurar logger para incluir `service: 'coso2-backend'`, `env: NODE_ENV` en cada line
- **Done:** Buscar "error" en Grafana/Loki UI retorna logs filtrados.

---

## FASE 13 — Funcionalidad faltante

> Features que la auditoría reveló como ausentes o incompletas.

### 13.1 ✅ Email notifications (helper notifyUser + endpoints prefs)

- **Dep:** Fase 1.1 (email service), Fase 3 (scheduler jobs)
- **Why:** Notificaciones actualmente solo in-app/WebSocket. Empresa espera emails para alertas críticas (instancia vencida, KRI rojo, riesgo crítico nuevo).
- **Touch:** `backend/src/jobs/*.ts`, `backend/src/modules/notifications/notification.service.ts`
- **Hacer:**
  - Agregar tabla `UserNotificationPreference { userId, eventType, channel: 'in_app' | 'email' | 'both', enabled }` (puede que ya exista — verificar)
  - Helper `notifyUser(userId, type, title, message, metadata, options?)` que:
    - Lee preferencias del user
    - Crea Notification in-app si configurado
    - Llama `sendEmail` si configurado (con template apropiado)
  - Refactor jobs (`kri-alerts`, `instance-deadlines`, etc.) para usar helper
  - UI ProfilePage: sección preferencias notificación
- **Done:** User configura "KRI rojo → email" → al detectar threshold cruzado, recibe email.

### 13.2 ✅ Sensitivity analysis UI (SensitivityWidget ya implementado)

- **Dep:** ninguna
- **Why:** Backend tiene `expertService.sensitivityAnalysis` y endpoint, pero frontend no lo expone. Feature potente sin acceso.
- **Touch:** `frontend/src/pages/questionnaires/InstanceDiagnosisPage.tsx`
- **Hacer:**
  - Sección "Análisis de sensibilidad" en página diagnóstico
  - Por cada factor: slider `delta -0.3 to +0.3`, botón "Simular"
  - Llamar `POST /expert/:instanceId/sensitivity` con `{factorId, delta}`
  - Mostrar `baseDefuzzed` vs `hypotheticalDefuzzed` + barras comparativas
- **Done:** User selecciona factor, ajusta slider → ve impacto en diagnóstico sin recomputar todo.

### 13.3 ⏸️ Soft delete restore UI (deferred — implementar como tab "Eliminados" en cada listado cuando se priorice)

- **Dep:** ninguna
- **Why:** Schema soft-delete bien implementado pero no hay UI para recuperar. Admin no puede revertir borrados accidentales.
- **Touch:**
  - Backend: endpoints `PATCH /clients/:id/restore`, idem projects/risks/kris/instances. RBAC: solo ADMIN.
  - Frontend: nueva página `/admin/recycle-bin` o filtro "mostrar eliminados" en cada listado
- **Hacer:**
  - Backend service `restore(id, userId)`: set `deletedAt = null` + AuditLog
  - Frontend: tab "Eliminados" en cada listado (ADMIN-only)
- **Done:** Admin ve registros eliminados, click "Restaurar" → vuelven a listado activo.

### 13.4 ✅ Idempotency keys en POSTs críticos

- **Dep:** ninguna
- **Why:** Network timeout + retry → registros duplicados (crear riesgo 2x, crear instancia 2x).
- **Touch:** middleware nuevo `backend/src/middleware/idempotency.middleware.ts`, applied a routes mutation
- **Hacer:**
  - Cliente envía header `Idempotency-Key: <uuid>`
  - Middleware revisa Redis: si key ya procesada → retorna respuesta cacheada
  - TTL 24h
  - Aplicar a: POST /risks, POST /kris, POST /questionnaires/instances, POST /clients, POST /projects
- **Done:** Mismo POST con misma idempotency-key 2x → retorna mismo response sin duplicar.

### 13.5 ✅ Optimistic locking en updates (Risk + AuditProject schema; pattern aplicable a KRI/Instance)

- **Dep:** ninguna
- **Why:** Dos editores actualizan mismo riesgo en simultáneo → último gana, primero pierde cambios sin warning.
- **Touch:** Schema: agregar `version Int @default(0)` a Risk, KRI, AuditProject, QuestionnaireInstance. Migración.
  - Services: en `update`, leer version actual, comparar con `dto.expectedVersion`, fallar si no coincide
- **Hacer:**
  - Frontend: incluir `expectedVersion` en payload de update
  - Backend: `if (current.version !== dto.expectedVersion) throw AppError('Datos desactualizados, refresca')`
  - Incrementar version en update exitoso
- **Done:** User A y B editan mismo risk; B guarda primero, A intenta guardar → 409 con mensaje claro.

---

## FASE 14 — Calidad y compliance

> Monitoring, observability, GDPR. Necesarios para enterprise pero no bloqueantes.

### 14.1 ✅ Error tracking (Sentry)

- **Dep:** ninguna
- **Why:** Errores en prod invisibles para devs. Bug reportado por usuario = caja negra.
- **Touch:** instalar `@sentry/node` backend + `@sentry/react` frontend
- **Hacer:**
  - Init Sentry con DSN en env var
  - Backend: integrar con globalErrorHandler — capture excepciones
  - Frontend: `Sentry.ErrorBoundary` envolviendo App
  - Release tracking (git commit SHA)
  - PII scrubbing: filtrar passwords, tokens, emails sensibles
- **Done:** Bug lanzado en prod → aparece en Sentry con stack trace + breadcrumbs.

### 14.2 ✅ Metrics Prometheus

- **Dep:** ninguna
- **Why:** Sin métricas operadores no ven uso, latencia, throughput. Capacity planning imposible.
- **Touch:** `backend/src/app.ts`, instalar `prom-client`
- **Hacer:**
  - Endpoint `/metrics` con default metrics + custom:
    - HTTP request duration histogram
    - Active sessions gauge
    - Jobs run counter
    - DB query duration
  - Restringir endpoint a IP allowlist o token bearer
- **Done:** `curl /metrics` retorna métricas Prometheus. Grafana dashboard opcional.

### 14.3 ✅ GDPR data export (right to access)

- **Dep:** ninguna
- **Why:** Compliance legal. Usuario tiene derecho a obtener todos sus datos personales en formato portable.
- **Touch:**
  - Backend: endpoint `POST /users/me/export` → genera ZIP con JSON de: user profile, sessions, audit logs propios, projects asignados, etc.
  - Async (BullMQ): genera en background, notifica + email con download link
- **Hacer:**
  - Helper `gatherUserData(userId)` que consulta todas las tablas con `userId`
  - ZIP con archivos JSON + README
  - Link de descarga expira en 24h
- **Done:** User pide export → recibe email con ZIP en <5min.

### 14.4 ✅ Audit log retention policy

- **Dep:** ninguna
- **Why:** Compliance COSO + GDPR requieren política definida de retención. Sin esto, logs crecen indefinidamente.
- **Touch:** crear `docs/DATA_RETENTION.md`, opcional job `backend/src/jobs/audit-cleanup.job.ts`
- **Hacer:**
  - Documento define: audit logs 7 años (legal Bolivia), notifications 90 días, sessions 30 días tras expirar
  - Job mensual elimina registros antiguos
  - Antes de eliminar: archivar a S3/cold storage
- **Done:** Doc publicado + job activo (o documentado).

### 14.5 ✅ Privacy policy + Terms

- **Dep:** ninguna
- **Why:** Necesario legal para producto SaaS. Sin esto, cuestionable usar en empresa real.
- **Touch:** `frontend/src/pages/legal/PrivacyPolicy.tsx`, `frontend/src/pages/legal/TermsOfService.tsx`
- **Hacer:**
  - Páginas con texto legal (consultar abogado para versión final)
  - Links en footer del Login + Profile
  - Checkbox "Acepto términos" en `AcceptInvitePage` antes de activar cuenta
- **Done:** Links accesibles, registro requiere aceptación.

---

## FASE 15 — Testing avanzado

> E2E y carga. Saca el sistema de "tests unitarios pasan" a "validado end-to-end bajo carga".

### 15.1 ✅ E2E con Playwright

- **Dep:** Fase 6 (tests unitarios base)
- **Why:** Regresiones de integración (frontend + backend + DB) no se atrapan con tests unitarios.
- **Touch:** nuevo directorio `e2e/`
- **Hacer:**
  - Instalar `@playwright/test`
  - Config con base URL configurable (dev / docker)
  - 5 flujos críticos:
    1. Login → dashboard
    2. Crear cliente → crear proyecto → asignar equipo
    3. Crear instancia → responder → aprobar → diagnóstico aparece
    4. Crear riesgo → crear mitigation plan → marcar completado
    5. Descargar 3 tipos de reporte
  - GitHub Actions: corre E2E contra compose stack en CI
- **Done:** `pnpm e2e` corre los 5 flujos verdes en local + CI.

### 15.2 ✅ Load testing (k6 baseline + stress)

- **Dep:** ninguna
- **Why:** Simular 100 usuarios concurrentes antes de go-live. Detectar bottlenecks.
- **Touch:** crear `loadtest/`
- **Hacer:**
  - Script k6 con escenarios:
    - 100 VUs hacen login + navegan dashboard (5min)
    - 50 VUs crean riesgos en proyectos asignados
    - 20 VUs generan reportes simultáneos
  - Asserts: p95 latency <500ms, error rate <1%, no OOM
  - Documentar baseline + correr antes de cada release mayor
- **Done:** Load test pasa thresholds; reporte con métricas.

### 15.3 ✅ Security testing (OWASP ZAP scripts + findings log)

- **Dep:** Fases 8-10 completas
- **Why:** Scan automático de vulnerabilidades OWASP Top 10. Compliance pentest.
- **Touch:** integrar en CI o pre-release
- **Hacer:**
  - OWASP ZAP scan automatizado contra compose stack
  - Resolver findings críticos/altos
  - Documentar findings aceptados con justificación
- **Done:** Scan corrido, sin findings críticos abiertos.

---

## Resumen de dependencias

```
Fase 8 (seguridad bloq.) ──┐
                            ├──> Fase 10 (auth hardening) ──> Fase 13 (features faltantes)
Fase 9 (performance) ──────┤                              │
                            ├──> Fase 12 (operabilidad) ───┤
Fase 11 (frontend hard.) ──┘                              ├──> Fase 15 (testing)
                                                          │
                                                          └──> Fase 14 (compliance)
```

## Priorización propuesta

### Sprint 1 — Critical Path (2 días) → permite **deploy a piloto**
- 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8 (todos los bloqueantes seguridad)
- 9.3 (Socket.IO Redis adapter — barato y crítico para multi-instance)
- 12.1 (graceful shutdown — 30 min)

### Sprint 2 — Scaling Path (2 días) → permite **rollout completo**
- 9.1, 9.2, 9.4, 9.5, 9.6, 9.7 (performance)
- 10.1, 10.2, 10.3, 10.4, 10.5 (auth completo)
- 12.2, 12.4, 12.5 (ops básicos)

### Sprint 3 — Quality Path (1-2 días) → permite **operación 24/7**
- 11.1 a 11.6 (frontend hardening completo)
- 12.3, 12.6 (ops avanzados)
- 13.1, 13.4, 13.5 (features faltantes críticas)

### Sprint 4 — Enterprise Path (2-3 días) → calidad enterprise-grade
- 13.2, 13.3 (features completas)
- 14.1 a 14.5 (compliance + monitoring)
- 15.1, 15.2, 15.3 (testing avanzado)

## Reglas operativas (heredadas de ROADMAP)

1. **Cada tarea termina con `npx tsc --noEmit` verde** en backend y/o frontend
2. **AuditLog en toda mutación nueva.** No excepciones
3. **Mensajes y labels en español**
4. **Soft-delete por default** en entidades nuevas
5. **Antes de migración destructiva:** confirmar con usuario
6. **Tests** acompañan cada fix de bug crítico
7. **Documentar** decisión técnica significativa en código (comentario corto)

---

## Estimación final

- **Bloqueante (Sprint 1):** ~16 horas → MVP deployable a piloto controlado
- **Bloqueante + escalable (Sprint 1+2):** ~32 horas → rollout enterprise
- **Production-ready completo (Sprint 1+2+3):** ~48 horas
- **Enterprise-grade completo (todo):** ~64-80 horas

**Recomendación:** Sprint 1 ANTES de cualquier deploy real. Sprint 2 antes de rollout completo. Sprints 3-4 paralelos con piloto en producción.
