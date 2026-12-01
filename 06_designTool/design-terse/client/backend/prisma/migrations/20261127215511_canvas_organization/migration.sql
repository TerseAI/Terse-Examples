-- AlterTable
ALTER TABLE "Canvas" ADD COLUMN     "organizationId" TEXT;

-- CreateIndex
CREATE INDEX "Canvas_organizationId_idx" ON "Canvas"("organizationId");
