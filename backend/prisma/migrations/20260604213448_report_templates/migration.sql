-- CreateEnum
CREATE TYPE "ReportScope" AS ENUM ('PROJECT', 'PORTFOLIO');

-- CreateTable
CREATE TABLE "report_templates" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scope" "ReportScope" NOT NULL DEFAULT 'PROJECT',
    "layout" JSONB NOT NULL,
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "report_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_templates_ownerId_idx" ON "report_templates"("ownerId");

-- CreateIndex
CREATE INDEX "report_templates_deletedAt_idx" ON "report_templates"("deletedAt");

-- AddForeignKey
ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
