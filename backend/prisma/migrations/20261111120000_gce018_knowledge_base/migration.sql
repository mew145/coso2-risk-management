-- Base de conocimiento G/CE-018 v2 (motor experto v3). Migración aditiva, no destructiva.

-- FuzzyRule: reglas genéricas (sin componente) + trazabilidad a la fuente
ALTER TABLE "fuzzy_rules" ALTER COLUMN "componentId" DROP NOT NULL;
ALTER TABLE "fuzzy_rules" ADD COLUMN "code" TEXT;
ALTER TABLE "fuzzy_rules" ADD COLUMN "source" TEXT;
ALTER TABLE "fuzzy_rules" ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'COMPONENTE';
CREATE UNIQUE INDEX "fuzzy_rules_code_key" ON "fuzzy_rules"("code");

-- RecommendationRule: cita a la fuente
ALTER TABLE "recommendation_rules" ADD COLUMN "source" TEXT;

-- ExpertDiagnosis: resultado PCI + memoria de trabajo
ALTER TABLE "expert_diagnoses" ADD COLUMN "pciResult" JSONB;
ALTER TABLE "expert_diagnoses" ADD COLUMN "workingMemory" JSONB;

-- Relación opcional: Prisma usa ON DELETE SET NULL por defecto para relaciones opcionales
ALTER TABLE "fuzzy_rules" DROP CONSTRAINT "fuzzy_rules_componentId_fkey";
ALTER TABLE "fuzzy_rules" ADD CONSTRAINT "fuzzy_rules_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "coso_components"("id") ON DELETE SET NULL ON UPDATE CASCADE;
