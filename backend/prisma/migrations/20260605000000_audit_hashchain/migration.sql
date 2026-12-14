-- AlterEnum: nuevos eventos auditables
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'APPROVE';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'REJECT';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'RESTORE';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VERIFY';

-- AlterTable: cadena de hashes + contexto enriquecido
ALTER TABLE "audit_logs"
  ADD COLUMN "seq" BIGINT,
  ADD COLUMN "prevHash" TEXT,
  ADD COLUMN "hash" TEXT,
  ADD COLUMN "chainVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "actorName" TEXT,
  ADD COLUMN "actorEmail" TEXT,
  ADD COLUMN "actorRole" TEXT,
  ADD COLUMN "userAgent" TEXT,
  ADD COLUMN "sessionId" UUID,
  ADD COLUMN "requestId" UUID,
  ADD COLUMN "reason" TEXT;

-- Index/constraints
CREATE UNIQUE INDEX "audit_logs_seq_key" ON "audit_logs"("seq");
CREATE UNIQUE INDEX "audit_logs_hash_key" ON "audit_logs"("hash");
CREATE INDEX "audit_logs_seq_idx" ON "audit_logs"("seq");
CREATE INDEX "audit_logs_actorEmail_idx" ON "audit_logs"("actorEmail");
