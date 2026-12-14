-- Hardening ERM — defensa a nivel DB contra carrera TOCTOU al crear apetito.
-- Índice único PARCIAL: un solo apetito ACTIVO por (cliente, categoría).
-- Prisma no modela índices parciales en schema.prisma → SQL manual.
-- Aditivo. Rollback: DROP INDEX "risk_appetites_client_category_active_uq";
CREATE UNIQUE INDEX "risk_appetites_client_category_active_uq"
  ON "risk_appetites" ("clientId", "category")
  WHERE "deletedAt" IS NULL;
