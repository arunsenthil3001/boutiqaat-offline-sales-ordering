import { prisma } from "@/lib/prisma";
import { assertStoreAccess, getAllowedStoreIds } from "@/lib/store-access";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type {
  DiscrepancyReason,
  Prisma,
  Product,
  ReceivingBoxLine,
  ReceivingToState,
} from "@prisma/client";

type TxClient = Prisma.TransactionClient;

export async function listReceivingTOs(
  userId: string,
  filters: { storeId?: string; states?: ReceivingToState[] }
) {
  const allowedStoreIds = await getAllowedStoreIds(userId);
  if (filters.storeId && !allowedStoreIds.includes(filters.storeId)) return [];

  return prisma.receivingTO.findMany({
    where: {
      storeId: filters.storeId ? filters.storeId : { in: allowedStoreIds },
      state: filters.states ? { in: filters.states } : undefined,
    },
    include: { store: true, boxes: true },
    orderBy: { name: "asc" },
  });
}

export async function getReceivingTO(userId: string, toId: string) {
  const to = await prisma.receivingTO.findUnique({
    where: { id: toId },
    include: {
      store: true,
      boxes: { include: { lines: { include: { product: true } } } },
    },
  });
  if (!to) throw new NotFoundError("Shipment not found");
  await assertStoreAccess(userId, to.storeId);
  return to;
}

export function computeToSummary(to: {
  boxes: { lines: { expectedQty: number; scannedQty: number }[] }[];
}) {
  let totalExpectedQty = 0;
  let totalScannedQty = 0;
  for (const box of to.boxes) {
    for (const line of box.lines) {
      totalExpectedQty += line.expectedQty;
      totalScannedQty += line.scannedQty;
    }
  }
  return { boxCount: to.boxes.length, totalExpectedQty, totalScannedQty };
}

async function getBoxWithAccessCheck(userId: string, boxId: string) {
  const box = await prisma.receivingBox.findUnique({
    where: { id: boxId },
    include: { to: true, lines: { include: { product: true } } },
  });
  if (!box) throw new NotFoundError("Box not found");
  await assertStoreAccess(userId, box.to.storeId);
  return box;
}

/**
 * MOCK: replace with real-time call to WMS-owned Lot Moderator API.
 * For this prototype we only check that a non-empty lot/serial string was
 * scanned/entered.
 */
async function _validateLotSerial(_product: Product, lotSerial: string | null | undefined): Promise<boolean> {
  return typeof lotSerial === "string" && lotSerial.trim().length > 0;
}

/**
 * action_scan_item(): the core scan-flow used by the box receiving screen.
 * `barcode` is matched against Product.sku (MOCK: a real barcode scan would
 * hit a proper barcode/GTIN lookup, not a direct SKU match).
 */
export async function scanItem(
  userId: string,
  boxId: string,
  barcode: string,
  lotSerial?: string | null
) {
  const box = await getBoxWithAccessCheck(userId, boxId);
  if (box.state === "completed" || box.state === "completed_discrepancy") {
    throw new ValidationError("Box is already completed. Use Recount to reopen it before scanning.");
  }

  const product = await prisma.product.findUnique({ where: { sku: barcode } });
  const matchingLine = product ? box.lines.find((l) => l.productId === product.id) : undefined;

  if (!product || !matchingLine) {
    // Never silently drop an unexpected scan -- log it for follow-up.
    await prisma.receivingUnexpectedLog.create({
      data: { toId: box.toId, boxId, barcode, scannedById: userId },
    });
    throw new ValidationError("Item not expected in this box");
  }

  if (matchingLine.scannedQty >= matchingLine.expectedQty) {
    throw new ValidationError("Already at expected quantity for this line.");
  }

  if (product.tracking === "serial") {
    const ok = await _validateLotSerial(product, lotSerial);
    if (!ok) {
      throw new ValidationError("A valid serial number is required for this item");
    }
  } else if (product.tracking === "lot") {
    if (!lotSerial || !lotSerial.trim()) {
      throw new ValidationError("A lot number is required for this item");
    }
  }

  const updatedLine = await prisma.$transaction(async (tx) => {
    const updated = await tx.receivingBoxLine.update({
      where: { id: matchingLine.id },
      data: {
        scannedQty: { increment: 1 },
        lotSerial: lotSerial ?? matchingLine.lotSerial,
      },
      include: { product: true },
    });
    if (box.state === "not_started") {
      await tx.receivingBox.update({ where: { id: boxId }, data: { state: "in_progress" } });
    }
    await recomputeToState(tx, box.toId);
    return updated;
  });

  return updatedLine;
}

/** Sets (or clears) a line's discrepancy classification ahead of Finish Box.
 * This is a plain classification update, not a quantity change, so it does
 * not go through _recordCorrection -- there is nothing to log a "previous
 * value" for. Once a box has been completed, changing its discrepancy
 * reason must go through Recount instead, same as quantities. */
export async function setLineDiscrepancyReason(
  userId: string,
  boxLineId: string,
  reason: DiscrepancyReason | null
) {
  const line = await prisma.receivingBoxLine.findUnique({
    where: { id: boxLineId },
    include: { box: { include: { to: true } } },
  });
  if (!line) throw new NotFoundError("Box line not found");
  await assertStoreAccess(userId, line.box.to.storeId);

  if (line.box.state === "completed" || line.box.state === "completed_discrepancy") {
    throw new ValidationError("Recount the box before changing its discrepancy reason");
  }

  return prisma.receivingBoxLine.update({
    where: { id: boxLineId },
    data: { discrepancyReason: reason },
  });
}

/**
 * Finish Box: blocks completion until every discrepant line (scanned !=
 * expected) has a discrepancy reason selected. No free text -- selection
 * only, enforced by the DiscrepancyReason enum at the schema level.
 */
export async function finishBox(userId: string, boxId: string) {
  const box = await getBoxWithAccessCheck(userId, boxId);
  if (box.state === "completed" || box.state === "completed_discrepancy") {
    throw new ValidationError("Box is already completed");
  }

  const missingReasons = box.lines.filter(
    (l) => l.scannedQty !== l.expectedQty && !l.discrepancyReason
  );
  if (missingReasons.length > 0) {
    const names = missingReasons.map((l) => l.product.name).join(", ");
    throw new ValidationError(
      `Select a discrepancy reason before finishing this box: ${names}`
    );
  }

  const hasDiscrepancy = box.lines.some((l) => l.scannedQty !== l.expectedQty);
  const newState = hasDiscrepancy ? "completed_discrepancy" : "completed";

  return prisma.$transaction(async (tx) => {
    const updated = await tx.receivingBox.update({
      where: { id: boxId },
      data: { state: newState },
      include: { lines: { include: { product: true } } },
    });
    await recomputeToState(tx, box.toId);
    return updated;
  });
}

/** Reopens a completed box so items can be recounted. Does not itself change
 * any line values -- subsequent adjustments must go through adjustBoxLineQty
 * so they are captured as corrections. */
export async function recountBox(userId: string, boxId: string) {
  const box = await getBoxWithAccessCheck(userId, boxId);
  if (box.state !== "completed" && box.state !== "completed_discrepancy") {
    throw new ValidationError("Only a completed box can be recounted");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.receivingBox.update({
      where: { id: boxId },
      data: { state: "in_progress" },
    });
    await recomputeToState(tx, box.toId);
    return updated;
  });
}

/** Appends an audit-trail row before ever touching the box line's scanned
 * quantity. Called consistently by adjustBoxLineQty -- no other code path
 * may write to ReceivingBoxLine.scannedQty after a recount. */
async function _recordCorrection(
  tx: TxClient,
  userId: string,
  line: ReceivingBoxLine,
  newScannedQty: number,
  reason: DiscrepancyReason
) {
  return tx.receivingCorrection.create({
    data: {
      boxLineId: line.id,
      previousScannedQty: line.scannedQty,
      newScannedQty,
      reason,
      correctedById: userId,
    },
  });
}

/** Adjusts a box line's scanned quantity during a recount (box must already
 * be back in `in_progress`). Every call is logged via _recordCorrection
 * before the line itself is updated. */
export async function adjustBoxLineQty(
  userId: string,
  boxLineId: string,
  newScannedQty: number,
  reason: DiscrepancyReason
) {
  const line = await prisma.receivingBoxLine.findUnique({
    where: { id: boxLineId },
    include: { box: { include: { to: true } } },
  });
  if (!line) throw new NotFoundError("Box line not found");
  await assertStoreAccess(userId, line.box.to.storeId);

  if (line.box.state !== "in_progress") {
    throw new ValidationError("Recount the box before adjusting scanned quantities");
  }
  if (newScannedQty < 0) {
    throw new ValidationError("scannedQty cannot be negative");
  }

  return prisma.$transaction(async (tx) => {
    await _recordCorrection(tx, userId, line, newScannedQty, reason);
    return tx.receivingBoxLine.update({
      where: { id: boxLineId },
      data: {
        scannedQty: newScannedQty,
        discrepancyReason: newScannedQty === line.expectedQty ? null : reason,
      },
    });
  });
}

/** Read-only correction history for a box line. */
export async function getBoxLineCorrections(userId: string, boxLineId: string) {
  const line = await prisma.receivingBoxLine.findUnique({
    where: { id: boxLineId },
    include: { box: { include: { to: true } } },
  });
  if (!line) throw new NotFoundError("Box line not found");
  await assertStoreAccess(userId, line.box.to.storeId);

  return prisma.receivingCorrection.findMany({
    where: { boxLineId },
    include: { correctedBy: { select: { id: true, name: true, email: true } } },
    orderBy: { correctedAt: "asc" },
  });
}

/**
 * Recomputes ReceivingTO.state purely from its boxes' current states, so it
 * is always consistent regardless of which action triggered the change:
 * - all boxes not_started            -> shipped
 * - all boxes completed/discrepancy  -> completed | completed_with_discrepancy
 * - anything in between              -> partially_received
 */
async function recomputeToState(tx: TxClient, toId: string) {
  const boxes = await tx.receivingBox.findMany({ where: { toId } });
  let state: ReceivingToState;

  if (boxes.length === 0 || boxes.every((b) => b.state === "not_started")) {
    state = "shipped";
  } else if (boxes.every((b) => b.state === "completed" || b.state === "completed_discrepancy")) {
    state = boxes.some((b) => b.state === "completed_discrepancy")
      ? "completed_with_discrepancy"
      : "completed";
  } else {
    state = "partially_received";
  }

  await tx.receivingTO.update({ where: { id: toId }, data: { state } });
}
