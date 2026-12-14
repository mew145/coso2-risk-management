#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# restore-drill.sh — Verifica que un backup .sql.gz se puede restaurar.
#
# Un backup que no se prueba NO es un backup. Este script:
#   1. Crea una DB temporal aislada (coso2_restore_test) en el mismo contenedor
#   2. Restaura el backup ahí (NO toca coso2_db)
#   3. Valida: tablas presentes, conteos > 0, migraciones aplicadas
#   4. Limpia la DB temporal
#
# Uso:
#   bash scripts/restore-drill.sh [ruta-backup.sql.gz|.sql.gz.enc]
#   (sin argumento → usa el backup más reciente en $BACKUPS_DIR | backend/backups | backups/)
#
#   Para backups cifrados (.enc) exporta la clave privada antes:
#     export BACKUP_PRIVATE_KEY=<base64 pkcs8>   # la del par offline
#
# Requiere: contenedor postgres corriendo (docker compose up -d postgres).
#           node disponible en PATH (para descifrar .enc).
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

CONTAINER="${PG_CONTAINER:-coso2-postgres}"
PG_USER="${DB_USER:-coso2_user}"
SRC_DB="${DB_NAME:-coso2_db}"
TEST_DB="coso2_restore_test"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# Directorios donde buscar backups (el más reciente gana):
#   1. $BACKUPS_DIR si está definido (misma env que usa backend/src/jobs/backup.job.ts)
#   2. backend/backups  → default del job cuando el backend corre local (cwd=backend/)
#   3. backups/ (raíz)  → dumps manuales pre-migración y copias del volumen Docker
#   (En Docker el job escribe en el volumen /app/backups; copiar con
#    `docker cp coso2-backend:/app/backups/<archivo> ./backups/` antes del drill.)
BACKUP_DIRS=("${BACKUPS_DIR:-$ROOT_DIR/backend/backups}" "$ROOT_DIR/backups")

# ── Resolver backup ──────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKUP="${1:-}"
if [ -z "$BACKUP" ]; then
  # Considera tanto planos como cifrados; el más reciente gana.
  BACKUP=""
  for d in "${BACKUP_DIRS[@]}"; do
    for f in "$d"/*.sql.gz "$d"/*.sql.gz.enc; do
      [ -f "$f" ] || continue
      if [ -z "$BACKUP" ] || [ "$f" -nt "$BACKUP" ]; then BACKUP="$f"; fi
    done
  done
fi
if [ -z "$BACKUP" ] || [ ! -f "$BACKUP" ]; then
  echo "❌ No se encontró backup. Uso: bash scripts/restore-drill.sh <backup.sql.gz|.enc>"
  exit 1
fi
echo "🗄️  Backup a probar: $(basename "$BACKUP") ($(du -h "$BACKUP" | cut -f1))"

# ── Descifrar si es .enc ──────────────────────────────────────────────────────
DECRYPTED_TMP=""
case "$BACKUP" in
  *.enc)
    if [ -z "${BACKUP_PRIVATE_KEY:-}" ]; then
      echo "❌ Backup cifrado. Exporta BACKUP_PRIVATE_KEY (clave privada base64) antes de correr."
      exit 1
    fi
    DECRYPTED_TMP="$(mktemp "${TMPDIR:-/tmp}/restore-drill.XXXXXX.sql.gz")"
    echo "🔓 Descifrando backup cifrado..."
    node "$SCRIPT_DIR/backup-decrypt.mjs" "$BACKUP" "$BACKUP_PRIVATE_KEY" "$DECRYPTED_TMP"
    BACKUP="$DECRYPTED_TMP"
    ;;
esac

# ── Verificar contenedor ─────────────────────────────────────────────────────
if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER}$"; then
  echo "❌ Contenedor '$CONTAINER' no está corriendo. Ejecuta: docker compose up -d postgres"
  exit 1
fi

cleanup() {
  echo "🧹 Limpiando DB temporal '$TEST_DB'..."
  docker exec "$CONTAINER" psql -U "$PG_USER" -d "$SRC_DB" \
    -c "DROP DATABASE IF EXISTS $TEST_DB WITH (FORCE);" >/dev/null 2>&1 || true
  [ -n "$DECRYPTED_TMP" ] && rm -f "$DECRYPTED_TMP"
}
trap cleanup EXIT

# ── 1. Crear DB temporal limpia ──────────────────────────────────────────────
echo "📦 Creando DB temporal '$TEST_DB'..."
docker exec "$CONTAINER" psql -U "$PG_USER" -d "$SRC_DB" \
  -c "DROP DATABASE IF EXISTS $TEST_DB WITH (FORCE);" >/dev/null
docker exec "$CONTAINER" psql -U "$PG_USER" -d "$SRC_DB" \
  -c "CREATE DATABASE $TEST_DB;" >/dev/null

# ── 2. Restaurar backup ──────────────────────────────────────────────────────
echo "♻️  Restaurando..."
gunzip -c "$BACKUP" | docker exec -i "$CONTAINER" psql -U "$PG_USER" -d "$TEST_DB" -q >/dev/null 2>&1

# ── 3. Validaciones ──────────────────────────────────────────────────────────
echo "🔎 Validando restauración..."
q() { docker exec "$CONTAINER" psql -U "$PG_USER" -d "$TEST_DB" -t -A -c "$1" 2>/dev/null | tr -d '[:space:]'; }

TABLES=$(q "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';")
MIGRATIONS=$(q "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL;")
USERS=$(q "SELECT count(*) FROM users;")
PROJECTS=$(q "SELECT count(*) FROM audit_projects;")

FAIL=0
check() {
  local label="$1" value="$2" min="$3"
  if [ -z "$value" ] || [ "$value" -lt "$min" ]; then
    echo "  ❌ $label: $value (esperado ≥ $min)"
    FAIL=1
  else
    echo "  ✓ $label: $value"
  fi
}

check "Tablas public" "$TABLES" 20
check "Migraciones aplicadas" "$MIGRATIONS" 1
check "Usuarios" "$USERS" 1
check "Proyectos" "$PROJECTS" 1

# Comparación opcional contra DB origen (drift de conteos)
SRC_TABLES=$(docker exec "$CONTAINER" psql -U "$PG_USER" -d "$SRC_DB" -t -A \
  -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';" 2>/dev/null | tr -d '[:space:]' || echo "?")
echo "  ℹ️  Tablas en '$SRC_DB' (origen vivo): $SRC_TABLES"

echo ""
if [ "$FAIL" -eq 0 ]; then
  echo "✅ RESTORE DRILL OK — el backup es restaurable y consistente."
  exit 0
else
  echo "❌ RESTORE DRILL FALLÓ — revisar el backup antes de confiar en él."
  exit 1
fi
