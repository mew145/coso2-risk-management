-- CreateEnum
CREATE TYPE "RiskOrigin" AS ENUM ('MANUAL', 'DERIVADO_DEFICIENCIA');

-- AlterTable
ALTER TABLE "kris" ADD COLUMN     "riskId" UUID;

-- AlterTable
ALTER TABLE "risks" ADD COLUMN     "origin" "RiskOrigin" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "sourceDeficiencyId" UUID;

-- CreateIndex
CREATE INDEX "kris_riskId_idx" ON "kris"("riskId");

-- CreateIndex
CREATE INDEX "risks_sourceDeficiencyId_idx" ON "risks"("sourceDeficiencyId");

-- AddForeignKey
ALTER TABLE "risks" ADD CONSTRAINT "risks_sourceDeficiencyId_fkey" FOREIGN KEY ("sourceDeficiencyId") REFERENCES "control_deficiencies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kris" ADD CONSTRAINT "kris_riskId_fkey" FOREIGN KEY ("riskId") REFERENCES "risks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
