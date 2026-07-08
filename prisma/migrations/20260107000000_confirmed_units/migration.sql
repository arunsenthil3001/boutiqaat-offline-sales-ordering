-- CreateTable
CREATE TABLE "replenishment_confirmed_units" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "lotSerial" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "replenishment_confirmed_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "replenishment_confirmed_units_lineId_idx" ON "replenishment_confirmed_units"("lineId");

-- AddForeignKey
ALTER TABLE "replenishment_confirmed_units" ADD CONSTRAINT "replenishment_confirmed_units_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "replenishment_request_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
