-- Composite indexes para queries frecuentes (dashboard, reports, jobs)
-- Sin CONCURRENTLY porque Prisma migrate no soporta dentro de transacción;
-- en prod alternativa: marcar migration como ya aplicada y crear manualmente.

-- Risks
CREATE INDEX IF NOT EXISTS "risks_projectId_deletedAt_idx" ON "risks"("projectId", "deletedAt");
CREATE INDEX IF NOT EXISTS "risks_projectId_riskLevel_deletedAt_idx" ON "risks"("projectId", "riskLevel", "deletedAt");

-- KRIs
CREATE INDEX IF NOT EXISTS "kris_projectId_isActive_deletedAt_idx" ON "kris"("projectId", "isActive", "deletedAt");

-- Questionnaire instances
CREATE INDEX IF NOT EXISTS "questionnaire_instances_projectId_status_deletedAt_idx" ON "questionnaire_instances"("projectId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "questionnaire_instances_dueDate_status_idx" ON "questionnaire_instances"("dueDate", "status");

-- Audit logs
CREATE INDEX IF NOT EXISTS "audit_logs_userId_createdAt_idx" ON "audit_logs"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "audit_logs_entityType_entityId_createdAt_idx" ON "audit_logs"("entityType", "entityId", "createdAt");
