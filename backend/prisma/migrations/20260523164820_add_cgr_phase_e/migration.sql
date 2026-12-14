-- CreateEnum
CREATE TYPE "RiskNature" AS ENUM ('INHERENTE', 'FRAUDE', 'CONTROL');

-- CreateEnum
CREATE TYPE "ReportStage" AS ENUM ('PENDIENTE', 'EVALUACION_COMPLETA', 'INFORME_BORRADOR', 'INFORME_REVISADO', 'INFORME_FINAL', 'ENTREGADO');

-- AlterTable
ALTER TABLE "audit_projects" ADD COLUMN     "entityProfile" JSONB,
ADD COLUMN     "reportStage" "ReportStage" NOT NULL DEFAULT 'PENDIENTE';

-- AlterTable
ALTER TABLE "risks" ADD COLUMN     "nature" "RiskNature" NOT NULL DEFAULT 'INHERENTE';
