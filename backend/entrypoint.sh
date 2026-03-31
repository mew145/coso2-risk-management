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

echo "Ejecutando seed..."
npx tsx prisma/seed.ts || echo "Seed ya ejecutado o fallo (continuando...)"

echo "Iniciando servidor..."
exec pnpm dev
