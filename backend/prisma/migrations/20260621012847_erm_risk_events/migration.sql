-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('AMENAZA', 'OPORTUNIDAD');

-- CreateTable
CREATE TABLE "risk_events" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "objectiveId" UUID,
    "componentId" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" "EventType" NOT NULL,
    "source" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ABIERTO',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "risk_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "risk_events_projectId_idx" ON "risk_events"("projectId");

-- CreateIndex
CREATE INDEX "risk_events_objectiveId_idx" ON "risk_events"("objectiveId");

-- CreateIndex
CREATE INDEX "risk_events_type_idx" ON "risk_events"("type");

-- CreateIndex
CREATE INDEX "risk_events_projectId_deletedAt_idx" ON "risk_events"("projectId", "deletedAt");

-- AddForeignKey
ALTER TABLE "risk_events" ADD CONSTRAINT "risk_events_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "audit_projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_events" ADD CONSTRAINT "risk_events_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "objectives"("id") ON DELETE SET NULL ON UPDATE CASCADE;
