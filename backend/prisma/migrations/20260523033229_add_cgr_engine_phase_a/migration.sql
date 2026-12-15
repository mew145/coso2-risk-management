-- CreateEnum
CREATE TYPE "DeficiencyType" AS ENUM ('CONTROL_INEXISTENTE', 'CONTROL_NO_DISENADO', 'CONTROL_MAL_APLICADO', 'NINGUNA');

-- DropForeignKey
ALTER TABLE "totp_backup_codes" DROP CONSTRAINT "totp_backup_codes_userId_fkey";

-- DropIndex
DROP INDEX "questionnaire_instances_dueDate_idx";

-- AlterTable
ALTER TABLE "expert_diagnoses" ADD COLUMN     "cgrEvaluation" JSONB;

-- AlterTable
ALTER TABLE "fuzzy_engine_configs" ADD COLUMN     "cgrBinaryThreshold" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "enableCGR" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "enableMamdani" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "question_responses" ADD COLUMN     "deficiencyType" "DeficiencyType";

-- AlterTable
ALTER TABLE "totp_backup_codes" ALTER COLUMN "id" DROP DEFAULT;

-- AddForeignKey
ALTER TABLE "totp_backup_codes" ADD CONSTRAINT "totp_backup_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
