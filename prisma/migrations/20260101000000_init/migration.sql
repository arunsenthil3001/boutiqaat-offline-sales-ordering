-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TrackingType" AS ENUM ('none', 'lot', 'serial');

-- CreateEnum
CREATE TYPE "ReplenishmentState" AS ENUM ('draft', 'submitted', 'confirmed', 'rejected');

-- CreateEnum
CREATE TYPE "PriorityWeight" AS ENUM ('offline_only', 'combined');

-- CreateEnum
CREATE TYPE "ReceivingToState" AS ENUM ('shipped', 'partially_received', 'completed', 'completed_with_discrepancy');

-- CreateEnum
CREATE TYPE "ReceivingBoxState" AS ENUM ('not_started', 'in_progress', 'completed', 'completed_discrepancy');

-- CreateEnum
CREATE TYPE "DiscrepancyReason" AS ENUM ('damaged', 'expired', 'miscount', 'missing', 'mis_shipped');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isSuperuser" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stores" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_access" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "ticketReference" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tracking" "TrackingType" NOT NULL DEFAULT 'none',
    "qtyAvailable" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "counters" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "replenishment_requests" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "requestDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "state" "ReplenishmentState" NOT NULL DEFAULT 'draft',
    "createdById" TEXT NOT NULL,

    CONSTRAINT "replenishment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "replenishment_request_lines" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "requestedQty" DOUBLE PRECISION NOT NULL,
    "confirmedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "priorityWeight" "PriorityWeight" NOT NULL DEFAULT 'combined',

    CONSTRAINT "replenishment_request_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_tos" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "requestId" TEXT,
    "state" "ReceivingToState" NOT NULL DEFAULT 'shipped',

    CONSTRAINT "receiving_tos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_boxes" (
    "id" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "boxCode" TEXT NOT NULL,
    "state" "ReceivingBoxState" NOT NULL DEFAULT 'not_started',

    CONSTRAINT "receiving_boxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_box_lines" (
    "id" TEXT NOT NULL,
    "boxId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "lotSerial" TEXT,
    "expectedQty" DOUBLE PRECISION NOT NULL,
    "scannedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discrepancyReason" "DiscrepancyReason",

    CONSTRAINT "receiving_box_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_corrections" (
    "id" TEXT NOT NULL,
    "boxLineId" TEXT NOT NULL,
    "previousScannedQty" DOUBLE PRECISION NOT NULL,
    "newScannedQty" DOUBLE PRECISION NOT NULL,
    "reason" "DiscrepancyReason" NOT NULL,
    "correctedById" TEXT NOT NULL,
    "correctedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receiving_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_unexpected_logs" (
    "id" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "boxId" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "scannedById" TEXT NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receiving_unexpected_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "stores_code_key" ON "stores"("code");

-- CreateIndex
CREATE INDEX "store_access_userId_active_idx" ON "store_access"("userId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "replenishment_requests_name_key" ON "replenishment_requests"("name");

-- CreateIndex
CREATE INDEX "replenishment_requests_storeId_idx" ON "replenishment_requests"("storeId");

-- CreateIndex
CREATE INDEX "replenishment_requests_state_idx" ON "replenishment_requests"("state");

-- CreateIndex
CREATE INDEX "replenishment_request_lines_requestId_idx" ON "replenishment_request_lines"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "receiving_tos_name_key" ON "receiving_tos"("name");

-- CreateIndex
CREATE INDEX "receiving_tos_storeId_idx" ON "receiving_tos"("storeId");

-- CreateIndex
CREATE INDEX "receiving_tos_state_idx" ON "receiving_tos"("state");

-- CreateIndex
CREATE INDEX "receiving_boxes_toId_idx" ON "receiving_boxes"("toId");

-- CreateIndex
CREATE INDEX "receiving_box_lines_boxId_idx" ON "receiving_box_lines"("boxId");

-- CreateIndex
CREATE INDEX "receiving_corrections_boxLineId_idx" ON "receiving_corrections"("boxLineId");

-- CreateIndex
CREATE INDEX "receiving_unexpected_logs_boxId_idx" ON "receiving_unexpected_logs"("boxId");

-- AddForeignKey
ALTER TABLE "store_access" ADD CONSTRAINT "store_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_access" ADD CONSTRAINT "store_access_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "replenishment_requests" ADD CONSTRAINT "replenishment_requests_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "replenishment_requests" ADD CONSTRAINT "replenishment_requests_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "replenishment_request_lines" ADD CONSTRAINT "replenishment_request_lines_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "replenishment_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "replenishment_request_lines" ADD CONSTRAINT "replenishment_request_lines_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_tos" ADD CONSTRAINT "receiving_tos_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_tos" ADD CONSTRAINT "receiving_tos_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "replenishment_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_boxes" ADD CONSTRAINT "receiving_boxes_toId_fkey" FOREIGN KEY ("toId") REFERENCES "receiving_tos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_box_lines" ADD CONSTRAINT "receiving_box_lines_boxId_fkey" FOREIGN KEY ("boxId") REFERENCES "receiving_boxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_box_lines" ADD CONSTRAINT "receiving_box_lines_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_corrections" ADD CONSTRAINT "receiving_corrections_boxLineId_fkey" FOREIGN KEY ("boxLineId") REFERENCES "receiving_box_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_corrections" ADD CONSTRAINT "receiving_corrections_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_unexpected_logs" ADD CONSTRAINT "receiving_unexpected_logs_toId_fkey" FOREIGN KEY ("toId") REFERENCES "receiving_tos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_unexpected_logs" ADD CONSTRAINT "receiving_unexpected_logs_boxId_fkey" FOREIGN KEY ("boxId") REFERENCES "receiving_boxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_unexpected_logs" ADD CONSTRAINT "receiving_unexpected_logs_scannedById_fkey" FOREIGN KEY ("scannedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hard backstop for boutiqaat.receiving.correction being append-only.
-- Application code (lib/receiving.ts _recordCorrection) only ever calls
-- create(); this trigger makes that a database-enforced guarantee rather
-- than something that only holds as long as nobody adds a write()/unlink()
-- code path later.
CREATE OR REPLACE FUNCTION receiving_corrections_append_only()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'receiving_corrections is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER receiving_corrections_no_update
BEFORE UPDATE ON "receiving_corrections"
FOR EACH ROW EXECUTE FUNCTION receiving_corrections_append_only();

CREATE TRIGGER receiving_corrections_no_delete
BEFORE DELETE ON "receiving_corrections"
FOR EACH ROW EXECUTE FUNCTION receiving_corrections_append_only();
