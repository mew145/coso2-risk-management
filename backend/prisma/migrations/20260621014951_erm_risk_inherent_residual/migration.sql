-- CreateEnum
CREATE TYPE "RiskResponseStrategy" AS ENUM ('EVITAR', 'ACEPTAR', 'REDUCIR', 'COMPARTIR');

-- AlterTable
ALTER TABLE "risks" ADD COLUMN     "inherentImpact" INTEGER,
ADD COLUMN     "inherentProbability" INTEGER,
ADD COLUMN     "objectiveId" UUID,
ADD COLUMN     "residualImpact" INTEGER,
ADD COLUMN     "residualLevel" "RiskLevel",
ADD COLUMN     "residualProbability" INTEGER,
ADD COLUMN     "responseStrategy" "RiskResponseStrategy",
ADD COLUMN     "riskEventId" UUID;

-- CreateIndex
CREATE INDEX "risks_objectiveId_idx" ON "risks"("objectiveId");

-- CreateIndex
CREATE INDEX "risks_riskEventId_idx" ON "risks"("riskEventId");

-- AddForeignKey
ALTER TABLE "risks" ADD CONSTRAINT "risks_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "objectives"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risks" ADD CONSTRAINT "risks_riskEventId_fkey" FOREIGN KEY ("riskEventId") REFERENCES "risk_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill no-destructivo (COSO ERM comp 4): la evaluación P×I vigente = inherente.
-- probability/impact quedan intactos; residual* permanece NULL hasta que se mitigue.
UPDATE "risks" SET "inherentProbability" = "probability", "inherentImpact" = "impact";
