-- Cuestionarios G/CE-018 v2 + versionado de diagnósticos (ISA 230 ¶15-16). Aditiva.

ALTER TABLE "questionnaire_templates" ADD COLUMN "escala" TEXT NOT NULL DEFAULT 'BINARIA';
ALTER TABLE "questionnaire_templates" ADD COLUMN "version" TEXT;
-- Las plantillas existentes son los cuestionarios CE/18 anteriores (escala 0-5)
UPDATE "questionnaire_templates" SET "escala" = 'ESCALA_0_5', "version" = 'CE/18 (anterior a G/CE-018 v2)';

ALTER TABLE "main_questions" ADD COLUMN "numero" TEXT;
ALTER TABLE "main_questions" ADD COLUMN "seccion" TEXT;

ALTER TABLE "expert_diagnoses" ADD COLUMN "supersededAt" TIMESTAMP(3);
ALTER TABLE "expert_diagnoses" ADD COLUMN "supersededReason" TEXT;
CREATE INDEX "expert_diagnoses_instanceId_supersededAt_idx" ON "expert_diagnoses"("instanceId", "supersededAt");
