-- CreateTable
CREATE TABLE "report_records" (
    "id" UUID NOT NULL,
    "projectId" UUID,
    "type" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "generatedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_records_projectId_idx" ON "report_records"("projectId");

-- CreateIndex
CREATE INDEX "report_records_createdAt_idx" ON "report_records"("createdAt");
