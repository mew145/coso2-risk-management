#!/bin/sh
set -e

echo "Esperando a que PostgreSQL esté listo..."
until npx prisma db execute --stdin <<EOF 2>/dev/null
SELECT 1;
EOF
do
  echo "PostgreSQL no está listo aún, reintentando en 2s..."
  sleep 2
done

echo "Generando Prisma Client..."
npx prisma generate

echo "Aplicando migraciones..."
npx prisma migrate deploy

# Seed DESTRUCTIVO (cleanDemoData borra clientes/proyectos/instancias/riesgos/diagnósticos).
# Solo corre si SEED_ON_START=true y nunca con NODE_ENV=production.
if [ "${SEED_ON_START:-false}" = "true" ]; then
  if [ "${NODE_ENV:-development}" = "production" ]; then
    echo "⚠️  SEED_ON_START=true ignorado: NODE_ENV=production. El seed NO se ejecuta en producción."
  else
    echo "⚠️  SEED_ON_START=true: ejecutando seed (se BORRARÁN los datos demo/negocio existentes)..."
    npx tsx prisma/seed.ts || echo "Seed falló (continuando...)"
  fi
else
  echo "Seed omitido (SEED_ON_START=${SEED_ON_START:-false}). Para cargar datos demo: SEED_ON_START=true o 'npx tsx prisma/seed.ts'."
fi

echo "Iniciando servidor..."
exec pnpm dev
