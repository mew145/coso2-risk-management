-- CreateEnum
CREATE TYPE "AppetiteLevel" AS ENUM ('BAJO', 'MODERADO', 'ALTO');

-- CreateTable
CREATE TABLE "risk_appetites" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "category" "ObjectiveCategory" NOT NULL,
    "level" "AppetiteLevel" NOT NULL,
    "maxExposureScore" INTEGER NOT NULL,
    "statement" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "risk_appetites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "risk_appetites_clientId_idx" ON "risk_appetites"("clientId");

-- CreateIndex
CREATE INDEX "risk_appetites_clientId_deletedAt_idx" ON "risk_appetites"("clientId", "deletedAt");

-- AddForeignKey
ALTER TABLE "risk_appetites" ADD CONSTRAINT "risk_appetites_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
