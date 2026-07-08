import { prisma } from "@/lib/prisma";
import { assertStoreAccess } from "@/lib/store-access";
import { NotFoundError } from "@/lib/errors";
import { getScanLog } from "@/lib/receiving";

const EXPIRY_SOON_DAYS = 90;

function formatDate(d: Date | null): string {
  return d ? d.toISOString().slice(0, 10) : "";
}

function computeExpiryStatus(expiryDate: Date | null): string {
  if (!expiryDate) return "N/A";
  const diffDays = (expiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return "Expired";
  if (diffDays <= EXPIRY_SOON_DAYS) return "Below 3 Months";
  return "OK";
}

function computeLineStatus(expectedQty: number, scannedQty: number): string {
  if (scannedQty === expectedQty) return "Full Qty";
  return scannedQty < expectedQty ? "Shortage" : "Excess";
}

function computeBoxStatusLabel(state: string): string {
  switch (state) {
    case "completed":
      return "Completed – Correct";
    case "completed_discrepancy":
      return "Completed – Discrepancy";
    case "in_progress":
      return "In Progress";
    default:
      return "Not Started";
  }
}

export type ToReportRow = {
  TO_Number: string;
  Box: string;
  Item_No: string;
  SKU_Name: string;
  Brand_Name: string;
  Expiry_Date: string;
  Warehouse_Confirmed_QTYs: number;
  KT_Confirmed_QTYs: number;
  Difference: number;
  Line_Status: string;
  Box_Status: string;
};

export type ValidationSummaryRow = ToReportRow & { Expiry_Status: string };

async function getToWithLines(userId: string, toId: string) {
  const to = await prisma.receivingTO.findUnique({
    where: { id: toId },
    include: { boxes: { include: { lines: { include: { product: true } } } } },
  });
  if (!to) throw new NotFoundError("Shipment not found");
  await assertStoreAccess(userId, to.storeId);
  return to;
}

/** Matches the WMS "Validation" export: per box/line comparison of
 * warehouse-expected vs. store-scanned quantities, plus an expiry freshness
 * check. Available any time receiving is in progress, not just at the end. */
export async function getValidationSummary(userId: string, toId: string): Promise<ValidationSummaryRow[]> {
  const to = await getToWithLines(userId, toId);
  const rows: ValidationSummaryRow[] = [];
  for (const box of to.boxes) {
    for (const line of box.lines) {
      rows.push({
        TO_Number: to.name,
        Box: box.boxCode,
        Item_No: line.product.sku,
        SKU_Name: line.product.name,
        Brand_Name: line.product.brand ?? "",
        Expiry_Date: formatDate(line.expiryDate),
        Warehouse_Confirmed_QTYs: line.expectedQty,
        KT_Confirmed_QTYs: line.scannedQty,
        Difference: line.scannedQty - line.expectedQty,
        Line_Status: computeLineStatus(line.expectedQty, line.scannedQty),
        Box_Status: computeBoxStatusLabel(box.state),
        Expiry_Status: computeExpiryStatus(line.expiryDate),
      });
    }
  }
  return rows;
}

/** Matches the WMS "TO Report" export -- the final closing report for the
 * PO/transfer order, same shape as Validation Summary minus Expiry_Status. */
export async function getToReport(userId: string, toId: string): Promise<ToReportRow[]> {
  const rows = await getValidationSummary(userId, toId);
  return rows.map(({ Expiry_Status, ...rest }) => {
    void Expiry_Status;
    return rest;
  });
}

export type ScanLogRow = {
  TO_Number: string;
  Box: string;
  Item_No: string;
  SKU_Name: string;
  Brand_Name: string;
  Expiry_Date: string;
  Barcode: string;
  Scan_Time: string;
  Emp_ID: string;
  Result: string;
  Recount_ID: number;
  Note: string;
};

const RESULT_LABELS: Record<string, string> = {
  ok: "OK",
  unexpected: "Unexpected item",
  already_complete: "Already at expected qty",
};

/** Matches the WMS scan log export shape exactly. */
export async function getScanLogRows(userId: string, toId: string): Promise<ScanLogRow[]> {
  const events = await getScanLog(userId, toId);
  return events.map((e) => ({
    TO_Number: e.to.name,
    Box: e.box.boxCode,
    Item_No: e.product?.sku ?? "",
    SKU_Name: e.product?.name ?? "",
    Brand_Name: e.product?.brand ?? "",
    Expiry_Date: "",
    Barcode: e.barcode,
    Scan_Time: e.scannedAt.toISOString(),
    Emp_ID: e.scannedBy.name,
    Result: RESULT_LABELS[e.result] ?? e.result,
    Recount_ID: e.recountGeneration,
    Note: e.note ?? "",
  }));
}
