import * as XLSX from "xlsx";
import { ValidationError } from "@/lib/errors";

export type ConfirmedUnitRow = {
  sku: string;
  // The composite scan barcode (e.g. "MU-00016056_LOT00134741") -- this is
  // literally what gets scanned during receiving, not a separate field the
  // receiver types in.
  barcode: string | null;
  qty: number;
  box: string;
  transferOrderNo: string;
  expiryDate: Date | null;
  brand: string | null;
};

/** Normalizes a header cell to match regardless of casing/spacing/underscores
 * (e.g. "Item No", "item_no", "ITEM-NO" all match "itemno"). */
function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s_-]/g, "");
}

const SKU_HEADERS = new Set(["itemno", "sku"]);
const BARCODE_HEADERS = new Set(["barcode"]);
const QTY_HEADERS = new Set(["qty", "quantity"]);
const BOX_HEADERS = new Set(["box"]);
const TRANSFER_ORDER_HEADERS = new Set(["transferorderno", "transferorder", "tonumber", "to"]);
const EXPIRY_HEADERS = new Set(["expirydate", "expiry"]);
const BRAND_HEADERS = new Set(["brand"]);

/**
 * Parses the WMS confirmation excel (real format, e.g. "KT TO Test"
 * exports): one row per (box, SKU, lot/serial) with an explicit QTY column
 * -- not one row per physical unit. Required columns: Item No (SKU), QTY,
 * Box, Transfer Order No. Barcode and Expiry Date are optional but used
 * when present.
 */
export function parseConfirmedUnitsExcel(buffer: ArrayBuffer): ConfirmedUnitRow[] {
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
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
  const find = (set: Set<string>) => [...set].map((h) => headerMap.get(h)).find(Boolean);

  const skuKey = find(SKU_HEADERS);
  const barcodeKey = find(BARCODE_HEADERS);
  const qtyKey = find(QTY_HEADERS);
  const boxKey = find(BOX_HEADERS);
  const transferOrderKey = find(TRANSFER_ORDER_HEADERS);
  const expiryKey = find(EXPIRY_HEADERS);
  const brandKey = find(BRAND_HEADERS);

  if (!skuKey) throw new ValidationError('The uploaded file is missing an "Item No" (SKU) column');
  if (!qtyKey) throw new ValidationError('The uploaded file is missing a "QTY" column');
  if (!boxKey) throw new ValidationError('The uploaded file is missing a "Box" column');
  if (!transferOrderKey) {
    throw new ValidationError('The uploaded file is missing a "Transfer Order No" column');
  }

  return rows.map((row, index) => {
    const rowNum = index + 2; // +1 for header row, +1 for 1-indexing

    const sku = String(row[skuKey] ?? "").trim();
    if (!sku) throw new ValidationError(`Row ${rowNum} is missing an Item No (SKU) value`);

    const qtyRaw = row[qtyKey];
    const qty = typeof qtyRaw === "number" ? qtyRaw : parseFloat(String(qtyRaw));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new ValidationError(`Row ${rowNum} has an invalid QTY value`);
    }

    const box = String(row[boxKey] ?? "").trim();
    if (!box) throw new ValidationError(`Row ${rowNum} is missing a Box value`);

    const transferOrderNo = String(row[transferOrderKey] ?? "").trim();
    if (!transferOrderNo) {
      throw new ValidationError(`Row ${rowNum} is missing a Transfer Order No value`);
    }

    const barcodeRaw = barcodeKey ? String(row[barcodeKey] ?? "").trim() : "";
    const expiryRaw = expiryKey ? row[expiryKey] : undefined;
    const expiryDate = expiryRaw instanceof Date ? expiryRaw : null;
    const brandRaw = brandKey ? String(row[brandKey] ?? "").trim() : "";

    return { sku, barcode: barcodeRaw || null, qty, box, transferOrderNo, expiryDate, brand: brandRaw || null };
  });
}

export type BulkLineRow = { sku: string; qty: number; uploaderId: string | null };

const BULK_SKU_HEADERS = new Set(["sku", "skuid", "itemno"]);
const BULK_QTY_HEADERS = new Set(["qty", "quantity"]);
const BULK_UPLOADER_HEADERS = new Set(["uploaderid", "uploader", "uploadedby"]);

/**
 * Parses the simple bulk-line upload file for Module 1's draft screen:
 * just `sku`, `qty`, and an optional `uploader_id` column, so store ops can
 * key in a whole request's worth of SKUs in a spreadsheet instead of one
 * line at a time. `uploader_id` is not trusted for attribution (the line
 * is always attributed to the authenticated session, per Module 3) -- if
 * present it's only cross-checked against the uploading user as a sanity
 * check against pasting the wrong file, see addRequestLinesBulk in
 * lib/replenishment.ts.
 */
export function parseBulkLinesFile(buffer: ArrayBuffer): BulkLineRow[] {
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

  const headerMap = new Map<string, string>();
  for (const key of Object.keys(rows[0])) {
    headerMap.set(normalizeHeader(key), key);
  }
  const find = (set: Set<string>) => [...set].map((h) => headerMap.get(h)).find(Boolean);

  const skuKey = find(BULK_SKU_HEADERS);
  const qtyKey = find(BULK_QTY_HEADERS);
  const uploaderKey = find(BULK_UPLOADER_HEADERS);

  if (!skuKey) throw new ValidationError('The uploaded file is missing a "sku" column');
  if (!qtyKey) throw new ValidationError('The uploaded file is missing a "qty" column');

  return rows.map((row, index) => {
    const rowNum = index + 2;

    const sku = String(row[skuKey] ?? "").trim();
    if (!sku) throw new ValidationError(`Row ${rowNum} is missing a sku value`);

    const qtyRaw = row[qtyKey];
    const qty = typeof qtyRaw === "number" ? qtyRaw : parseFloat(String(qtyRaw));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new ValidationError(`Row ${rowNum} has an invalid qty value`);
    }

    const uploaderRaw = uploaderKey ? String(row[uploaderKey] ?? "").trim() : "";

    return { sku, qty, uploaderId: uploaderRaw || null };
  });
}

export type ProductCatalogRow = {
  sku: string;
  name: string;
  brand: string | null;
  tracking: "none" | "lot" | "serial";
};

const CATALOG_SKU_HEADERS = new Set(["sku", "skuid", "itemno"]);
const CATALOG_NAME_HEADERS = new Set(["name", "skuname", "productname"]);
const CATALOG_BRAND_HEADERS = new Set(["brand"]);
const CATALOG_TRACKING_HEADERS = new Set(["tracking", "trackingtype"]);
const TRACKING_VALUES = new Set(["none", "lot", "serial"]);

/**
 * Parses the SKU master list upload: what actually populates the SKU
 * dropdown everywhere else in the app (Module 1's "Add Line", the bulk
 * line uploads). Required: `sku`, `name`. Optional: `brand`, `tracking`
 * (one of none/lot/serial, defaults to none).
 */
export function parseProductCatalogFile(buffer: ArrayBuffer): ProductCatalogRow[] {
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

  const headerMap = new Map<string, string>();
  for (const key of Object.keys(rows[0])) {
    headerMap.set(normalizeHeader(key), key);
  }
  const find = (set: Set<string>) => [...set].map((h) => headerMap.get(h)).find(Boolean);

  const skuKey = find(CATALOG_SKU_HEADERS);
  const nameKey = find(CATALOG_NAME_HEADERS);
  const brandKey = find(CATALOG_BRAND_HEADERS);
  const trackingKey = find(CATALOG_TRACKING_HEADERS);

  if (!skuKey) throw new ValidationError('The uploaded file is missing a "sku" column');
  if (!nameKey) throw new ValidationError('The uploaded file is missing a "name" column');

  return rows.map((row, index) => {
    const rowNum = index + 2;

    const sku = String(row[skuKey] ?? "").trim();
    if (!sku) throw new ValidationError(`Row ${rowNum} is missing a sku value`);

    const name = String(row[nameKey] ?? "").trim();
    if (!name) throw new ValidationError(`Row ${rowNum} is missing a name value`);

    const brandRaw = brandKey ? String(row[brandKey] ?? "").trim() : "";

    const trackingRaw = trackingKey ? String(row[trackingKey] ?? "").trim().toLowerCase() : "";
    if (trackingRaw && !TRACKING_VALUES.has(trackingRaw)) {
      throw new ValidationError(`Row ${rowNum} has an invalid tracking value "${trackingRaw}" (expected none/lot/serial)`);
    }
    const tracking = (trackingRaw || "none") as "none" | "lot" | "serial";

    return { sku, name, brand: brandRaw || null, tracking };
  });
}

/** Builds a downloadable .xlsx file from an array of plain row objects --
 * used for the Scan Log / Validation Summary / TO Report exports, whose
 * column order must match the WMS format exactly. */
export function buildXlsxBuffer(rows: Record<string, unknown>[], sheetName = "Sheet1"): Buffer {
  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
