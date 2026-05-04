-- AlterTable
ALTER TABLE "expert_diagnoses" ADD COLUMN     "engineVersion" TEXT DEFAULT 'v1',
ADD COLUMN     "firingTrace" JSONB,
ADD COLUMN     "uncertainty" JSONB,
ADD COLUMN     "warnings" JSONB;

-- CreateTable
CREATE TABLE "component_output_mfs" (
    "id" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "parameters" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "component_output_mfs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuzzy_engine_configs" (
    "id" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "tNorm" TEXT NOT NULL DEFAULT 'min',
    "tConorm" TEXT NOT NULL DEFAULT 'max',
    "defuzzMethod" TEXT NOT NULL DEFAULT 'centroid',
    "aggregationOperator" TEXT NOT NULL DEFAULT 'owa',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fuzzy_engine_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_rules" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "scopeId" UUID,
    "antecedents" JSONB NOT NULL,
    "templateEs" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "minMu" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recommendation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "component_output_mfs_componentId_name_key" ON "component_output_mfs"("componentId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fuzzy_engine_configs_componentId_key" ON "fuzzy_engine_configs"("componentId");

-- AddForeignKey
ALTER TABLE "component_output_mfs" ADD CONSTRAINT "component_output_mfs_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "coso_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuzzy_engine_configs" ADD CONSTRAINT "fuzzy_engine_configs_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "coso_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
