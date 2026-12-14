-- AlterTable
ALTER TABLE "control_deficiencies" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sampling_procedures" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;
