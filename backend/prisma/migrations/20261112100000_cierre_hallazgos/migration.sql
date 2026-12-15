-- Cierre de hallazgos de revisión (papeles de trabajo, informe analítico, muestreo §6.4.2,
-- reapertura de instancias, fecha de corte). Migración aditiva.
ALTER TABLE "question_responses" ADD COLUMN "workPaperRefDesign" TEXT;
ALTER TABLE "question_responses" ADD COLUMN "naJustification" TEXT;

ALTER TABLE "questionnaire_instances" ADD COLUMN "supervisorId" UUID;
ALTER TABLE "questionnaire_instances" ADD COLUMN "reopenedAt" TIMESTAMP(3);
ALTER TABLE "questionnaire_instances" ADD COLUMN "reopenedById" UUID;
ALTER TABLE "questionnaire_instances" ADD COLUMN "reopenReason" TEXT;

ALTER TABLE "control_deficiencies" ADD COLUMN "numero" INTEGER;
ALTER TABLE "control_deficiencies" ADD COLUMN "comentariosResponsables" TEXT;
ALTER TABLE "control_deficiencies" ADD COLUMN "opinionResponsables" TEXT;
ALTER TABLE "control_deficiencies" ADD COLUMN "recomendacionAceptada" BOOLEAN;
ALTER TABLE "control_deficiencies" ADD COLUMN "fechaImplantacion" TIMESTAMP(3);

ALTER TABLE "sampling_procedures" ADD COLUMN "riesgoAceptacion" DECIMAL(5,2);
ALTER TABLE "sampling_procedures" ADD COLUMN "desvioEsperado" DECIMAL(5,2);
ALTER TABLE "sampling_procedures" ADD COLUMN "numeroDesvios" INTEGER;
ALTER TABLE "sampling_procedures" ADD COLUMN "desvioMuestra" DECIMAL(5,2);
ALTER TABLE "sampling_procedures" ADD COLUMN "limiteSuperior" DECIMAL(5,2);
ALTER TABLE "sampling_procedures" ADD COLUMN "conclusion" TEXT;
ALTER TABLE "sampling_procedures" ADD COLUMN "mainQuestionId" UUID;

ALTER TABLE "audit_projects" ADD COLUMN "fechaCorte" TIMESTAMP(3);
ALTER TABLE "audit_projects" ADD COLUMN "origenOrden" TEXT;
ALTER TABLE "audit_projects" ADD COLUMN "categoriasObjetivos" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "audit_projects" ADD COLUMN "informesResponsabilidad" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "fuzzy_rules" ADD COLUMN "adminOverride" BOOLEAN NOT NULL DEFAULT false;
