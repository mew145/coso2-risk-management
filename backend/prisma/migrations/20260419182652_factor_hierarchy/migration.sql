-- AlterTable
ALTER TABLE "factors" ADD COLUMN     "code" TEXT,
ADD COLUMN     "parentId" UUID,
ALTER COLUMN "influence" SET DEFAULT 0;

-- AddForeignKey
ALTER TABLE "factors" ADD CONSTRAINT "factors_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "factors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
