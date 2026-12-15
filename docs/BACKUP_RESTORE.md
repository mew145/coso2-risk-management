# BACKUP & RESTORE — Delta Consult COSO II

> Procedimientos operativos para backup automático y restauración en caso de disaster.

## Estrategia de backup

### Backups automáticos
- **Job programado**: `backup.job.ts` corre diariamente a las **06:00 UTC** (02:00 Bolivia, hora valle).
- **Pipeline**: `pg_dump --format=plain → gzip → /app/backups/coso2_<db>_<timestamp>.sql.gz`.
- **Volumen Docker**: `backend-backups` (declarado en `docker-compose.yml`), montado en `/app/backups`. Persistente entre restarts del container.
- **Directorio configurable**: env `BACKUPS_DIR` (opcional). Default `<cwd>/backups` → `/app/backups` en el contenedor, `backend/backups` al correr el backend local desde `backend/`. `scripts/restore-drill.sh` busca en `$BACKUPS_DIR`, `backend/backups` y `backups/` (raíz).
- **Retención**: 30 días. Backups más antiguos del tipo `automatic` se borran automáticamente + registro `BackupRecord` asociado.
- **Integridad**: cada backup tiene SHA-256 logueado (primeros 16 chars). Verificable contra archivo.
- **Registro**: cada backup crea fila en tabla `BackupRecord` con `type`, `filePath`, `sizeBytes`, `status`, `createdById` (primer ADMIN activo).

### Producción: cifrado obligatorio, scheduler coordinado y permisos

- **Cifrado obligatorio en producción**: `env.ts` rechaza el arranque con `NODE_ENV=production` si falta
  `BACKUP_PUBLIC_KEY` (generar con `node scripts/backup-genkey.mjs`; la privada se guarda OFFLINE).
  Los archivos quedan como `coso2_<db>_<timestamp>.sql.gz.enc`.
- **Scheduler multi-réplica**: el job `backup` (06:00 UTC) usa lock Redis (`scheduler:lock:backup`) y
  `scheduler:lastRun:backup` persistente → una sola réplica lo ejecuta, un reinicio no lo duplica y, si el
  proceso estuvo caído a la hora programada, se recupera dentro de las 6 h siguientes (catch-up).
  Sin Redis: fallback in-process con warning en log.
- **Imagen prod (`USER node`)**: `/app/backups` pertenece a `node`. Un volumen `backend-backups` creado antes
  por la imagen dev (root) puede requerir `docker run --rm -v coso2_backend-backups:/b alpine chown -R 1000:1000 /b`.
- **Restore drill CI** (`.github/workflows/ci.yml`, semanal): ejecuta el job REAL `runBackupJob` con
  `BACKUPS_DIR`, descifra con la privada efímera, restaura en una DB nueva y valida tablas/migraciones/usuarios.

### Objetivos
- **RPO (Recovery Point Objective)**: 24 horas máximo (próximo backup completo). Para RPO menor, configurar WAL archiving o backups más frecuentes.
- **RTO (Recovery Time Objective)**: 30 minutos para restauración completa siguiendo este documento.

---

## Verificación de backups

### Listar backups disponibles
```bash
# Desde el container backend
docker exec coso2-backend ls -lh /app/backups

# O desde el host (si el volumen está bind-mounted)
docker volume inspect coso2_backend-backups --format '{{ .Mountpoint }}'
ls -lh <mountpoint>
```

### Verificar registros en DB
```sql
SELECT id, type, "filePath", "sizeBytes", status, "createdAt"
FROM backup_records
ORDER BY "createdAt" DESC
LIMIT 10;
```

### Verificar integridad de un backup (sin restaurar)
```bash
# Verificar que el archivo no esté corrupto
docker exec coso2-backend gzip -t /app/backups/coso2_coso2_db_2026-05-20T06-00-00.sql.gz
echo "Exit code: $?"  # 0 = OK

# Ver primeras líneas del SQL (header de pg_dump)
docker exec coso2-backend sh -c "gzip -dc /app/backups/coso2_coso2_db_2026-05-20T06-00-00.sql.gz | head -20"
```

---

## Restauración completa

> ⚠️ **DESTRUCTIVO**: Estas operaciones SOBRESCRIBEN la base de datos actual. Hacer backup adicional antes si la DB tiene datos posteriores al backup.

### Pre-requisitos
1. Confirmar identidad del backup (archivo correcto, fecha, checksum).
2. Avisar a usuarios — la app estará caída durante restore.
3. Hacer snapshot de la DB actual por si necesitas rollback.

### Paso 1: Snapshot defensivo (DB actual)
```bash
# Backup manual antes de tocar nada
docker exec coso2-postgres pg_dump -U coso2_user -d coso2_db \
  --format=plain --no-owner --no-privileges \
  | gzip > /tmp/preRestore_$(date +%Y%m%d_%H%M%S).sql.gz
```

### Paso 2: Detener backend
```bash
docker compose stop backend frontend
# DB sigue arriba para recibir el restore
```

### Paso 3: Drop + recreate database
```bash
# Conectarse como superuser
docker exec -it coso2-postgres psql -U postgres

# En psql:
DROP DATABASE coso2_db;
CREATE DATABASE coso2_db OWNER coso2_user;
\q
```

### Paso 4: Restaurar backup
```bash
# Desde el container backend (tiene postgresql-client)
docker exec coso2-backend sh -c \
  "gzip -dc /app/backups/coso2_coso2_db_2026-05-20T06-00-00.sql.gz \
   | psql postgresql://coso2_user:coso2_pass@postgres:5432/coso2_db"
```

### Paso 5: Verificar restore
```bash
# Contar filas en tablas críticas
docker exec coso2-postgres psql -U coso2_user -d coso2_db -c \
  "SELECT
     (SELECT count(*) FROM users) AS users,
     (SELECT count(*) FROM audit_projects) AS projects,
     (SELECT count(*) FROM risks) AS risks,
     (SELECT count(*) FROM audit_logs) AS audit_logs;"
```

### Paso 6: Re-iniciar app

> ℹ️ El backend **ya NO ejecuta el seed al arrancar** (`SEED_ON_START=false` por defecto en `docker-compose.yml`;
> además el seed nunca corre con `NODE_ENV=production`). El seed es destructivo (`cleanDemoData()` borra clientes,
> proyectos, instancias, respuestas, riesgos y diagnósticos), así que **verificar que `SEED_ON_START` NO esté en `true`**
> antes de reiniciar, o el restore se perdería.

```bash
# Confirmar que el seed está desactivado
docker compose config | grep SEED_ON_START   # debe mostrar "false"

docker compose start backend frontend

# Verificar healthcheck
curl -f http://localhost:3000/api/v1/health

# Re-verificar conteos: deben coincidir con los del Paso 5 (el arranque no debe tocar datos)
docker exec coso2-postgres psql -U coso2_user -d coso2_db -c   "SELECT
     (SELECT count(*) FROM users) AS users,
     (SELECT count(*) FROM audit_projects) AS projects,
     (SELECT count(*) FROM risks) AS risks,
     (SELECT count(*) FROM audit_logs) AS audit_logs;"
```

### Paso 7: Smoke test
1. Login con usuario admin existente.
2. Verificar lista de proyectos.
3. Abrir una instancia respondida.
4. Generar un reporte simple (PDF diagnóstico).
5. Verificar audit log más reciente refleja el restore.

---

## Restauración parcial (una sola tabla)

> Útil si solo se corrompió un dataset (ej. todos los riesgos de un proyecto fueron borrados accidentalmente).

```bash
# Extraer SQL completo del backup
docker exec coso2-backend sh -c \
  "gzip -dc /app/backups/coso2_xxx.sql.gz" > /tmp/full_dump.sql

# Filtrar solo la tabla deseada (manual o con scripts)
sed -n '/^COPY public.risks/,/^\\\.$/p' /tmp/full_dump.sql > /tmp/risks_only.sql

# Restore en DB de staging primero (no en prod directo)
psql postgresql://stage_user:pass@stage_host:5432/coso2_db < /tmp/risks_only.sql

# Si OK, aplicar a prod CON CUIDADO (puede requerir TRUNCATE + INSERT)
```

---

## Backup manual on-demand

Si necesitas un backup fuera del horario programado (ej. antes de una migración riesgosa):

```bash
# Trigger inmediato del job (requiere endpoint admin — pendiente Fase 14)
# Por ahora, ejecutar pg_dump manualmente:
docker exec coso2-postgres sh -c \
  "pg_dump -U coso2_user -d coso2_db --format=plain --no-owner --no-privileges \
   | gzip > /tmp/manual_$(date +%Y%m%d_%H%M%S).sql.gz"

# Copiar al host
docker cp coso2-postgres:/tmp/manual_*.sql.gz ./backups/
```

---

## Replicación off-site (RECOMENDADO para producción)

El volumen Docker es local al host. Si el servidor se daña físicamente, los backups se pierden.

### Opción A: Sync a S3 (recomendado)
```bash
# Cron diario después del backup automático (06:30 UTC = 02:30 Bolivia)
30 6 * * * docker exec coso2-backend sh -c \
  "aws s3 sync /app/backups s3://coso2-backups-empresa/ \
   --exclude '*' --include '*.sql.gz' \
   --storage-class STANDARD_IA"

# Configurar lifecycle S3:
#   - 30 días → Glacier
#   - 365 días → Deep Archive
#   - 7 años → eliminar (compliance COSO Bolivia)
```

### Opción B: rsync a NAS/servidor remoto
```bash
30 6 * * * rsync -az --delete \
  /var/lib/docker/volumes/coso2_backend-backups/_data/ \
  backup-server:/backups/coso2/
```

### Opción C: Restic (cifrado + dedup)
```bash
restic -r sftp:backup-server:/restic/coso2 backup /var/lib/docker/volumes/coso2_backend-backups/_data
```

---

## Política de retención

| Tipo | Duración | Ubicación | Justificación |
|------|----------|-----------|---------------|
| Diario | 30 días | Volume local | Recovery rápido reciente |
| Semanal | 12 semanas | S3 Standard-IA | Recovery medio plazo |
| Mensual | 12 meses | S3 Glacier | Compliance + auditorías |
| Anual | 7 años | S3 Deep Archive | Retención legal Bolivia |

## Plan de testing periódico

> **Un backup que nunca se restauró no es un backup**. Test trimestral mínimo.

1. **Mensual**: verificar integridad de los últimos 7 backups (`gzip -t`).
2. **Trimestral**: restore completo en entorno de staging. Comparar conteos críticos contra prod.
3. **Anual**: simulacro de DR completo. Cronometrar RTO real.

Documentar cada test en `/docs/RESTORE_TESTS.md` con: fecha, backup origen, tiempo, hallazgos.

---

## Escalación

Si la restauración falla o hay corrupción detectada:
1. **NO sobrescribir backups buenos** con datos corruptos.
2. Notificar al lead técnico.
3. Si está down >30min, comunicar a usuarios + activar contingencia (modo lectura desde réplica si existe).
4. Post-mortem obligatorio dentro de 48h documentando causa raíz + acciones preventivas.
