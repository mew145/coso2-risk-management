-- CreateEnum
CREATE TYPE "SamplingType" AS ENUM ('CRITERIO', 'ESTADISTICO');

-- AlterTable
ALTER TABLE "question_responses" ADD COLUMN     "complianceTests" JSONB;

-- CreateTable
CREATE TABLE "sampling_procedures" (
    "id" UUID NOT NULL,
    "instanceId" UUID NOT NULL,
    "type" "SamplingType" NOT NULL,
    "universo" INTEGER NOT NULL,
    "muestra" INTEGER NOT NULL,
    "criterio" TEXT,
    "confianza" DECIMAL(5,2),
    "errorTolerable" DECIMAL(5,2),
    "metodologia" TEXT NOT NULL,
    "hallazgos" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "sampling_procedures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sampling_procedures_instanceId_idx" ON "sampling_procedures"("instanceId");

-- CreateIndex
CREATE INDEX "sampling_procedures_type_idx" ON "sampling_procedures"("type");

-- CreateIndex
CREATE INDEX "sampling_procedures_instanceId_deletedAt_idx" ON "sampling_procedures"("instanceId", "deletedAt");

-- AddForeignKey
ALTER TABLE "sampling_procedures" ADD CONSTRAINT "sampling_procedures_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "questionnaire_instances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
