-- CreateEnum
CREATE TYPE "ObjectiveCategory" AS ENUM ('ESTRATEGICO', 'OPERATIVO', 'REPORTE', 'CUMPLIMIENTO');

-- CreateTable
CREATE TABLE "objectives" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "code" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "ObjectiveCategory" NOT NULL,
    "toleranceThreshold" INTEGER,
    "ownerUserId" UUID,
    "status" TEXT NOT NULL DEFAULT 'ACTIVO',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "objectives_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "objectives_projectId_idx" ON "objectives"("projectId");

-- CreateIndex
CREATE INDEX "objectives_category_idx" ON "objectives"("category");

-- CreateIndex
CREATE INDEX "objectives_projectId_deletedAt_idx" ON "objectives"("projectId", "deletedAt");

-- AddForeignKey
ALTER TABLE "objectives" ADD CONSTRAINT "objectives_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "audit_projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
