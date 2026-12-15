-- CreateEnum
CREATE TYPE "SignificatividadDeficiencia" AS ENUM ('MUY_SIGNIFICATIVAS', 'SIGNIFICATIVAS', 'NO_SIGNIFICATIVAS');

-- CreateTable
CREATE TABLE "control_deficiencies" (
    "id" UUID NOT NULL,
    "instanceId" UUID NOT NULL,
    "responseId" UUID,
    "componentId" UUID NOT NULL,
    "factorId" UUID,
    "deficiencyType" "DeficiencyType" NOT NULL,
    "significatividad" "SignificatividadDeficiencia" NOT NULL,
    "titulo" TEXT NOT NULL,
    "condicion" TEXT NOT NULL DEFAULT '',
    "criterio" TEXT NOT NULL DEFAULT '',
    "causa" TEXT NOT NULL DEFAULT '',
    "efecto" TEXT NOT NULL DEFAULT '',
    "recomendacion" TEXT,
    "auditorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "control_deficiencies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "control_deficiencies_instanceId_idx" ON "control_deficiencies"("instanceId");

-- CreateIndex
CREATE INDEX "control_deficiencies_componentId_idx" ON "control_deficiencies"("componentId");

-- CreateIndex
CREATE INDEX "control_deficiencies_factorId_idx" ON "control_deficiencies"("factorId");

-- CreateIndex
CREATE INDEX "control_deficiencies_deficiencyType_idx" ON "control_deficiencies"("deficiencyType");

-- CreateIndex
CREATE INDEX "control_deficiencies_significatividad_idx" ON "control_deficiencies"("significatividad");

-- CreateIndex
CREATE INDEX "control_deficiencies_instanceId_deletedAt_idx" ON "control_deficiencies"("instanceId", "deletedAt");

-- AddForeignKey
ALTER TABLE "control_deficiencies" ADD CONSTRAINT "control_deficiencies_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "questionnaire_instances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_deficiencies" ADD CONSTRAINT "control_deficiencies_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "question_responses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_deficiencies" ADD CONSTRAINT "control_deficiencies_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "coso_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_deficiencies" ADD CONSTRAINT "control_deficiencies_factorId_fkey" FOREIGN KEY ("factorId") REFERENCES "factors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_deficiencies" ADD CONSTRAINT "control_deficiencies_auditorId_fkey" FOREIGN KEY ("auditorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
