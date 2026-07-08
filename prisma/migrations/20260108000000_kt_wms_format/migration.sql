-- AlterTable: replenishment_confirmed_units now stores one row per WMS
-- confirmation excel line (real format has an explicit QTY column, plus
-- transfer order / box / composite barcode / expiry), not one row per unit.
ALTER TABLE "replenishment_confirmed_units" DROP COLUMN "lotSerial";
ALTER TABLE "replenishment_confirmed_units" ADD COLUMN "transferOrderNo" TEXT NOT NULL DEFAULT '';
ALTER TABLE "replenishment_confirmed_units" ADD COLUMN "box" TEXT NOT NULL DEFAULT '';
ALTER TABLE "replenishment_confirmed_units" ADD COLUMN "barcode" TEXT;
ALTER TABLE "replenishment_confirmed_units" ADD COLUMN "qty" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "replenishment_confirmed_units" ADD COLUMN "expiryDate" TIMESTAMP(3);
ALTER TABLE "replenishment_confirmed_units" ALTER COLUMN "transferOrderNo" DROP DEFAULT;
ALTER TABLE "replenishment_confirmed_units" ALTER COLUMN "box" DROP DEFAULT;
ALTER TABLE "replenishment_confirmed_units" ALTER COLUMN "qty" DROP DEFAULT;

-- AlterTable: receiving_box_lines gains an expiry date, carried forward
-- from the WMS confirmation excel.
ALTER TABLE "receiving_box_lines" ADD COLUMN "expiryDate" TIMESTAMP(3);
