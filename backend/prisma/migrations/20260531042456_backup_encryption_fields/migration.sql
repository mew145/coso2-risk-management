-- AlterTable
ALTER TABLE "backup_records" ADD COLUMN     "algorithm" TEXT,
ADD COLUMN     "checksum" TEXT,
ADD COLUMN     "encrypted" BOOLEAN NOT NULL DEFAULT false;
