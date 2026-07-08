import * as XLSX from "xlsx";
import { ValidationError } from "@/lib/errors";

export type ConfirmedUnitRow = { sku: string; lotSerial: string | null };

/** Normalizes a header cell to match regardless of casing/spacing/underscores
 * (e.g. "Lot Serial", "lot_serial", "LOT-SERIAL" all match "lotserial"). */
function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s_-]/g, "");
}

const SKU_HEADERS = new Set(["sku"]);
const LOT_SERIAL_HEADERS = new Set(["lotserial", "lot", "serial"]);

/**
 * Parses the WMS-provided confirmation excel: one row per confirmed
 * physical unit, with a SKU column and a lot_serial column (lot_serial may
 * be blank for products that aren't lot/serial tracked -- the row still
 * counts toward that SKU's confirmed quantity).
 */
export function parseConfirmedUnitsExcel(buffer: ArrayBuffer): ConfirmedUnitRow[] {
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new ValidationError("The uploaded file has no sheets");
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  if (rows.length === 0) {
    throw new ValidationError("The uploaded file has no data rows");
  }

  const headerMap = new Map<string, string>(); // normalized -> original key
  for (const key of Object.keys(rows[0])) {
    headerMap.set(normalizeHeader(key), key);
  }

  const skuKey = [...SKU_HEADERS].map((h) => headerMap.get(h)).find(Boolean);
  const lotSerialKey = [...LOT_SERIAL_HEADERS].map((h) => headerMap.get(h)).find(Boolean);

  if (!skuKey) {
    throw new ValidationError('The uploaded file is missing a "SKU" column');
  }

  return rows.map((row, index) => {
    const sku = String(row[skuKey] ?? "").trim();
    if (!sku) {
      throw new ValidationError(`Row ${index + 2} is missing a SKU value`);
    }
    const rawLotSerial = lotSerialKey ? String(row[lotSerialKey] ?? "").trim() : "";
    return { sku, lotSerial: rawLotSerial || null };
  });
}
