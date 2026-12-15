-- AlterTable
ALTER TABLE "audit_projects" ADD COLUMN     "paragraphEmphasis" TEXT,
ADD COLUMN     "strengths" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "professionalLicense" TEXT;
