-- Optimistic locking: agregar columna version a tablas con edición concurrente
ALTER TABLE "audit_projects" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "risks" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 0;
