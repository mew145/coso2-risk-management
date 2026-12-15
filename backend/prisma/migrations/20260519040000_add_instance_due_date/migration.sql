-- Add dueDate to QuestionnaireInstance for deadline tracking
ALTER TABLE "questionnaire_instances" ADD COLUMN "dueDate" TIMESTAMP(3);
CREATE INDEX "questionnaire_instances_dueDate_idx" ON "questionnaire_instances"("dueDate");
