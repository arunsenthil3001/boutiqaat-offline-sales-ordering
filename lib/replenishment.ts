import { prisma } from "@/lib/prisma";
import { nextSequence } from "@/lib/sequence";
import { assertStoreAccess, getAllowedStoreIds } from "@/lib/store-access";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { BulkLineRow, ConfirmedUnitRow } from "@/lib/excel";
import type { PriorityWeight, ReplenishmentState } from "@prisma/client";

export async function listReplenishmentRequests(
  userId: string,
  filters: { storeId?: string; state?: ReplenishmentState }
) {
  const allowedStoreIds = await getAllowedStoreIds(userId);
  if (filters.storeId) {
    // Hard filter: requesting a store outside the allow-list yields no rows,
    // never a peek at another store's data.
    if (!allowedStoreIds.includes(filters.storeId)) return [];
  }

  return prisma.replenishmentRequest.findMany({
    where: {
      storeId: filters.storeId ? filters.storeId : { in: allowedStoreIds },
      state: filters.state,
    },
    include: { store: true },
    orderBy: { requestDate: "desc" },
  });
}

export async function getReplenishmentRequest(userId: string, requestId: string) {
  const request = await prisma.replenishmentRequest.findUnique({
    where: { id: requestId },
    include: {
      store: true,
      lines: { include: { product: true } },
      receivingTOs: { select: { id: true, name: true } },
    },
  });
  if (!request) throw new NotFoundError("Replenishment request not found");
  await assertStoreAccess(userId, request.storeId);
  return request;
}

export async function createReplenishmentRequest(userId: string, storeId: string) {
  await assertStoreAccess(userId, storeId);

  return prisma.$transaction(async (tx) => {
    const name = await nextSequence(tx, "replenishment_request", "REQ");
    return tx.replenishmentRequest.create({
      data: { name, storeId, createdById: userId },
      include: { store: true, lines: true },
    });
  });
}

export async function addRequestLine(
  userId: string,
  requestId: string,
  input: { productId: string; requestedQty: number; priorityWeight?: PriorityWeight }
) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "draft") {
    throw new ValidationError("Lines can only be added while the request is in draft");
  }
  if (input.requestedQty <= 0) {
    throw new ValidationError("requestedQty must be greater than zero");
  }

  return prisma.replenishmentRequestLine.create({
    data: {
      requestId,
      productId: input.productId,
      requestedQty: input.requestedQty,
      priorityWeight: input.priorityWeight ?? "combined",
    },
    include: { product: true },
  });
}

/**
 * Bulk line entry for the draft screen: upload a simple sku/qty/uploader_id
 * file instead of using "Add Line" one SKU at a time. `uploaderId`, when
 * present in the file, is only cross-checked against the authenticated
 * session (by id or email) as a sanity check against uploading the wrong
 * file -- it never determines attribution, which always follows the
 * session per Module 3.
 *
 * A row for a SKU that already has a line on this request adds to that
 * line's requestedQty rather than creating a duplicate line.
 */
export async function addRequestLinesBulk(userId: string, requestId: string, rows: BulkLineRow[]) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "draft") {
    throw new ValidationError("Lines can only be added while the request is in draft");
  }
  if (rows.length === 0) {
    throw new ValidationError("The uploaded file has no rows");
  }

  const currentUser = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const mismatchedUploader = rows.find(
    (r) =>
      r.uploaderId &&
      r.uploaderId.toLowerCase() !== currentUser.id.toLowerCase() &&
      r.uploaderId.toLowerCase() !== currentUser.email.toLowerCase()
  );
  if (mismatchedUploader) {
    throw new ValidationError(
      `Uploaded file's uploader_id ("${mismatchedUploader.uploaderId}") doesn't match your account (${currentUser.email}) -- check you're uploading the right file`
    );
  }

  const skus = [...new Set(rows.map((r) => r.sku))];
  const products = await prisma.product.findMany({ where: { sku: { in: skus } } });
  const productBySku = new Map(products.map((p) => [p.sku, p]));
  const unknownSkus = skus.filter((sku) => !productBySku.has(sku));
  if (unknownSkus.length > 0) {
    throw new ValidationError(`Unknown SKU(s) in uploaded file: ${unknownSkus.join(", ")}`);
  }

  const qtyByProductId = new Map<string, number>();
  for (const row of rows) {
    const productId = productBySku.get(row.sku)!.id;
    qtyByProductId.set(productId, (qtyByProductId.get(productId) ?? 0) + row.qty);
  }

  const existingLineByProductId = new Map(request.lines.map((l) => [l.productId, l]));

  return prisma.$transaction(async (tx) => {
    for (const [productId, qty] of qtyByProductId) {
      const existing = existingLineByProductId.get(productId);
      if (existing) {
        await tx.replenishmentRequestLine.update({
          where: { id: existing.id },
          data: { requestedQty: existing.requestedQty + qty },
        });
      } else {
        await tx.replenishmentRequestLine.create({
          data: { requestId, productId, requestedQty: qty },
        });
      }
    }
    return tx.replenishmentRequestLine.findMany({
      where: { requestId },
      include: { product: true },
    });
  });
}

export async function removeRequestLine(userId: string, requestId: string, lineId: string) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "draft") {
    throw new ValidationError("Lines can only be removed while the request is in draft");
  }
  const line = request.lines.find((l) => l.id === lineId);
  if (!line) throw new NotFoundError("Line not found on this request");
  await prisma.replenishmentRequestLine.delete({ where: { id: lineId } });
}

/**
 * action_submit(): the store-ops action. Locks in requestedQty and moves
 * draft -> submitted. This represents the request being sent to OFS;
 * confirmedQty stays 0 on every line until the confirmation below.
 */
export async function submitReplenishmentRequest(userId: string, requestId: string) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "draft") {
    throw new ValidationError("Only draft requests can be submitted");
  }
  if (request.lines.length === 0) {
    throw new ValidationError("Add at least one line before submitting");
  }

  return prisma.replenishmentRequest.update({
    where: { id: requestId },
    data: { state: "submitted" },
    include: { store: true, lines: { include: { product: true } } },
  });
}

/**
 * action_confirm(): MVP interim process -- there is no real-time OFS API
 * yet. OFS sends a confirmation by email, and store ops confirms in-app by
 * uploading the WMS confirmation excel (real format: Item No/SKU, Barcode,
 * QTY, Box, Transfer Order No, Expiry Date -- one row per (box, SKU,
 * lot/serial), not one row per physical unit). This is not a synthetic
 * stock check; confirmedQty is the sum of QTY across every row matching a
 * line's product.
 *
 * Every line on the request must have at least one matching row, and every
 * row's SKU must belong to a line on this request -- partial/mismatched
 * uploads are rejected rather than silently ignored.
 *
 * On success this also auto-creates the receiving shipment(s): rows are
 * grouped by Transfer Order No (one ReceivingTO per distinct WMS TO number
 * -- named with that real number, not a generated one), then by Box
 * (one ReceivingBox per distinct box), then by (product, barcode) for the
 * box lines (expectedQty = summed QTY). The barcode carried onto each line
 * is the same composite value receiving will scan -- no separate lot/serial
 * entry needed there.
 */
export async function confirmReplenishmentRequestWithExcel(
  userId: string,
  requestId: string,
  rows: ConfirmedUnitRow[]
) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "submitted") {
    throw new ValidationError("Only submitted requests can be confirmed");
  }
  if (rows.length === 0) {
    throw new ValidationError("The uploaded file has no rows");
  }

  const skus = [...new Set(rows.map((r) => r.sku))];
  const products = await prisma.product.findMany({ where: { sku: { in: skus } } });
  const productBySku = new Map(products.map((p) => [p.sku, p]));
  const productById = new Map(products.map((p) => [p.id, p]));

  const unknownSkus = skus.filter((sku) => !productBySku.has(sku));
  if (unknownSkus.length > 0) {
    throw new ValidationError(`Unknown SKU(s) in uploaded file: ${unknownSkus.join(", ")}`);
  }

  const lineByProductId = new Map(request.lines.map((l) => [l.productId, l]));
  const rowsOffRequest = rows.filter((r) => !lineByProductId.has(productBySku.get(r.sku)!.id));
  if (rowsOffRequest.length > 0) {
    const skusList = [...new Set(rowsOffRequest.map((r) => r.sku))].join(", ");
    throw new ValidationError(`Uploaded file has SKU(s) not on this request: ${skusList}`);
  }

  const missingLines = request.lines.filter(
    (line) => !rows.some((r) => productBySku.get(r.sku)!.id === line.productId)
  );
  if (missingLines.length > 0) {
    const names = missingLines.map((l) => l.product.name).join(", ");
    throw new ValidationError(`Uploaded file is missing rows for: ${names}`);
  }

  const qtyByProductId = new Map<string, number>();
  const brandByProductId = new Map<string, string>();
  for (const row of rows) {
    const product = productBySku.get(row.sku)!;
    qtyByProductId.set(product.id, (qtyByProductId.get(product.id) ?? 0) + row.qty);
    if (row.brand && !brandByProductId.has(product.id)) {
      brandByProductId.set(product.id, row.brand);
    }
  }

  // transferOrderNo -> box -> (productId::barcode) -> expected line
  type LineGroup = { productId: string; barcode: string | null; qty: number; expiryDate: Date | null };
  const byTransferOrder = new Map<string, Map<string, Map<string, LineGroup>>>();
  for (const row of rows) {
    const product = productBySku.get(row.sku)!;
    let byBox = byTransferOrder.get(row.transferOrderNo);
    if (!byBox) {
      byBox = new Map();
      byTransferOrder.set(row.transferOrderNo, byBox);
    }
    let lineGroups = byBox.get(row.box);
    if (!lineGroups) {
      lineGroups = new Map();
      byBox.set(row.box, lineGroups);
    }
    const groupKey = `${product.id}::${row.barcode ?? ""}`;
    const existing = lineGroups.get(groupKey);
    if (existing) {
      existing.qty += row.qty;
      existing.expiryDate = existing.expiryDate ?? row.expiryDate;
    } else {
      lineGroups.set(groupKey, {
        productId: product.id,
        barcode: row.barcode,
        qty: row.qty,
        expiryDate: row.expiryDate,
      });
    }
  }

  return prisma.$transaction(async (tx) => {
    // Backfill brand from the confirmation excel -- it's the only place
    // this system currently learns it, and every report format needs it.
    for (const [productId, brand] of brandByProductId) {
      if (!productById.get(productId)?.brand) {
        await tx.product.update({ where: { id: productId }, data: { brand } });
      }
    }

    for (const line of request.lines) {
      await tx.replenishmentRequestLine.update({
        where: { id: line.id },
        data: { confirmedQty: qtyByProductId.get(line.productId) ?? 0 },
      });
    }

    await tx.replenishmentConfirmedUnit.createMany({
      data: rows.map((row) => ({
        lineId: lineByProductId.get(productBySku.get(row.sku)!.id)!.id,
        transferOrderNo: row.transferOrderNo,
        box: row.box,
        barcode: row.barcode,
        qty: row.qty,
        expiryDate: row.expiryDate,
      })),
    });

    const updatedRequest = await tx.replenishmentRequest.update({
      where: { id: requestId },
      data: { state: "confirmed" },
      include: { store: true, lines: { include: { product: true } } },
    });

    const createdTOs = [];
    for (const [transferOrderNo, byBox] of byTransferOrder) {
      const to = await tx.receivingTO.create({
        data: {
          name: transferOrderNo,
          storeId: request.storeId,
          requestId: request.id,
          state: "shipped",
          boxes: {
            create: [...byBox.entries()].map(([boxCode, lineGroups]) => ({
              boxCode,
              state: "not_started",
              lines: {
                create: [...lineGroups.values()].map((g) => ({
                  productId: g.productId,
                  lotSerial: g.barcode,
                  expectedQty: g.qty,
                  expiryDate: g.expiryDate,
                })),
              },
            })),
          },
        },
      });
      createdTOs.push(to);
    }

    return { request: updatedRequest, tos: createdTOs };
  });
}

/** Deletes a draft request outright (its lines cascade). Only draft --
 * once submitted, a request represents something sent onward (to OFS, or
 * eventually a receiving shipment), so it's rejected instead, never
 * deleted, to keep that history. A draft was never sent anywhere, so
 * there's nothing to preserve a record of. */
export async function deleteReplenishmentRequest(userId: string, requestId: string) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "draft") {
    throw new ValidationError("Only draft requests can be deleted -- reject a submitted one instead");
  }
  await prisma.replenishmentRequest.delete({ where: { id: requestId } });
}

export async function rejectReplenishmentRequest(userId: string, requestId: string) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state === "confirmed" || request.state === "rejected") {
    throw new ValidationError(`Cannot reject a request in state ${request.state}`);
  }
  return prisma.replenishmentRequest.update({
    where: { id: requestId },
    data: { state: "rejected" },
  });
}
