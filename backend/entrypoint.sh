#!/bin/sh
set -e

echo "⏳ Generando Prisma Client..."
npx prisma generate

echo "⏳ Aplicando migraciones..."
npx prisma migrate deploy

echo "⏳ Ejecutando seed..."
npx tsx prisma/seed.ts || echo "⚠️  Seed ya ejecutado o falló (continuando...)"

echo "🚀 Iniciando servidor..."
exec pnpm dev
