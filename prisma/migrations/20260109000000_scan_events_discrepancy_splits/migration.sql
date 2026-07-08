-- Product gains brand (referenced by every WMS report format)
ALTER TABLE "products" ADD COLUMN "brand" TEXT;

-- Box tracks which recount pass it's on, stamped onto scan events
ALTER TABLE "receiving_boxes" ADD COLUMN "recountGeneration" INTEGER NOT NULL DEFAULT 1;

-- A discrepant line's gap can now be split across multiple reasons with
-- their own quantities (e.g. 10 missing + 10 damaged), replacing the
-- single discrepancyReason enum.
ALTER TABLE "receiving_box_lines" DROP COLUMN "discrepancyReason";

CREATE TABLE "receiving_discrepancy_splits" (
    "id" TEXT NOT NULL,
    "boxLineId" TEXT NOT NULL,
    "reason" "DiscrepancyReason" NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receiving_discrepancy_splits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "receiving_discrepancy_splits_boxLineId_idx" ON "receiving_discrepancy_splits"("boxLineId");

ALTER TABLE "receiving_discrepancy_splits" ADD CONSTRAINT "receiving_discrepancy_splits_boxLineId_fkey" FOREIGN KEY ("boxLineId") REFERENCES "receiving_box_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- receiving_unexpected_logs is superseded by receiving_scan_events, which
-- logs every scan attempt (success, unexpected, already-complete), not
-- just unmatched ones.
ALTER TABLE "receiving_unexpected_logs" DROP CONSTRAINT IF EXISTS "receiving_unexpected_logs_toId_fkey";
ALTER TABLE "receiving_unexpected_logs" DROP CONSTRAINT IF EXISTS "receiving_unexpected_logs_boxId_fkey";
ALTER TABLE "receiving_unexpected_logs" DROP CONSTRAINT IF EXISTS "receiving_unexpected_logs_scannedById_fkey";
DROP TABLE "receiving_unexpected_logs";

CREATE TYPE "ScanResult" AS ENUM ('ok', 'unexpected', 'already_complete');

CREATE TABLE "receiving_scan_events" (
    "id" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "boxId" TEXT NOT NULL,
    "productId" TEXT,
    "barcode" TEXT NOT NULL,
    "result" "ScanResult" NOT NULL,
    "note" TEXT,
    "recountGeneration" INTEGER NOT NULL,
    "scannedById" TEXT NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receiving_scan_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "receiving_scan_events_boxId_idx" ON "receiving_scan_events"("boxId");
CREATE INDEX "receiving_scan_events_toId_idx" ON "receiving_scan_events"("toId");

ALTER TABLE "receiving_scan_events" ADD CONSTRAINT "receiving_scan_events_toId_fkey" FOREIGN KEY ("toId") REFERENCES "receiving_tos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "receiving_scan_events" ADD CONSTRAINT "receiving_scan_events_boxId_fkey" FOREIGN KEY ("boxId") REFERENCES "receiving_boxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "receiving_scan_events" ADD CONSTRAINT "receiving_scan_events_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "receiving_scan_events" ADD CONSTRAINT "receiving_scan_events_scannedById_fkey" FOREIGN KEY ("scannedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
