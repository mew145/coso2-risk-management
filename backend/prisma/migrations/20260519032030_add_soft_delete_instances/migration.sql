-- AlterTable
ALTER TABLE "questionnaire_instances" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "questionnaire_instances_deletedAt_idx" ON "questionnaire_instances"("deletedAt");
