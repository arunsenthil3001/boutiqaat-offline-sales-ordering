import { prisma } from "@/lib/prisma";
import { assertStoreAccess, getAllowedStoreIds } from "@/lib/store-access";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type {
  DiscrepancyReason,
  Prisma,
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
      boxes: {
        include: { lines: { include: { product: true, discrepancySplits: true } } },
      },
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
    include: {
      to: true,
      lines: { include: { product: true, discrepancySplits: true } },
    },
  });
  if (!box) throw new NotFoundError("Box not found");
  await assertStoreAccess(userId, box.to.storeId);
  return box;
}

/** Leaner than getBoxWithAccessCheck: scanItem only ever needs
 * productId/lotSerial/expectedQty/scannedQty per line, not the full
 * product record or discrepancy splits -- on the highest-frequency action
 * in the app (a warehouse team scanning item after item), the extra joins
 * are pure overhead. */
async function getBoxForScan(userId: string, boxId: string) {
  const box = await prisma.receivingBox.findUnique({
    where: { id: boxId },
    select: {
      id: true,
      toId: true,
      state: true,
      recountGeneration: true,
      to: { select: { storeId: true } },
      lines: {
        select: { id: true, productId: true, lotSerial: true, expectedQty: true, scannedQty: true },
      },
    },
  });
  if (!box) throw new NotFoundError("Box not found");
  await assertStoreAccess(userId, box.to.storeId);
  return box;
}

/**
 * action_scan_item(): the core scan-flow used by the box receiving screen.
 *
 * A scan is matched two ways: first against a line's expected composite
 * barcode (carried forward from the WMS confirmation excel -- this is the
 * real barcode physically scanned off a lot/serial label, e.g.
 * "MU-00016056_LOT00134741"), falling back to a bare Product.sku match for
 * lines with no specific expected barcode. Because a product can have
 * multiple box lines (one per distinct lot/serial), a scan fills the first
 * not-yet-complete line among the matches rather than assuming there is
 * only one.
 *
 * Every attempt -- match, unexpected, or already-at-expected-qty -- is
 * logged as a ReceivingScanEvent, matching the WMS scan log export format.
 * Nothing is ever silently dropped.
 */
export async function scanItem(userId: string, boxId: string, barcode: string) {
  const box = await getBoxForScan(userId, boxId);
  if (box.state === "completed" || box.state === "completed_discrepancy") {
    throw new ValidationError("Box is already completed. Use Recount to reopen it before scanning.");
  }

  let candidateLines = box.lines.filter((l) => l.lotSerial && l.lotSerial === barcode);
  let matchedProductId: string | null = candidateLines[0]?.productId ?? null;
  if (candidateLines.length === 0) {
    const product = await prisma.product.findUnique({ where: { sku: barcode } });
    if (product) {
      matchedProductId = product.id;
      candidateLines = box.lines.filter((l) => l.productId === product.id);
    }
  }

  async function logScan(result: "ok" | "unexpected" | "already_complete", note: string, productId: string | null) {
    await prisma.receivingScanEvent.create({
      data: {
        toId: box.toId,
        boxId,
        productId,
        barcode,
        result,
        note,
        recountGeneration: box.recountGeneration,
        scannedById: userId,
      },
    });
  }

  if (candidateLines.length === 0) {
    await logScan("unexpected", "Item not expected in this box.", matchedProductId);
    throw new ValidationError("Item not expected in this box");
  }

  const matchingLine = candidateLines.find((l) => l.scannedQty < l.expectedQty);
  if (!matchingLine) {
    await logScan("already_complete", "Already at expected quantity for this line.", matchedProductId);
    throw new ValidationError("Already at expected quantity for this line.");
  }

  const updatedLine = await prisma.$transaction(async (tx) => {
    const updated = await tx.receivingBoxLine.update({
      where: { id: matchingLine.id },
      data: { scannedQty: { increment: 1 } },
    });
    // recomputeToState only needs to run when a box's state actually
    // changes -- that's a one-time transition per box (not_started ->
    // in_progress on its first scan), not something that can change again
    // on every subsequent scan within an already in_progress box. Skipping
    // it there cuts two DB round-trips off the vast majority of scans,
    // which matters a lot on the single highest-frequency action in the app.
    if (box.state === "not_started") {
      await tx.receivingBox.update({ where: { id: boxId }, data: { state: "in_progress" } });
      await recomputeToState(tx, box.toId);
    }
    await tx.receivingScanEvent.create({
      data: {
        toId: box.toId,
        boxId,
        productId: matchingLine.productId,
        barcode,
        result: "ok",
        note: "Counted normally.",
        recountGeneration: box.recountGeneration,
        scannedById: userId,
      },
    });
    return updated;
  });

  return updatedLine;
}

/** The remaining gap on a line that discrepancy splits must fully account
 * for before Finish Box will allow completion. */
function lineGap(line: { expectedQty: number; scannedQty: number }): number {
  return Math.abs(line.expectedQty - line.scannedQty);
}

/** Adds one reason+qty split toward explaining a discrepant line's gap
 * (e.g. expected 100, scanned 80: two calls -- 10 missing, 10 damaged).
 * Once a box has been completed, splits must go through Recount first,
 * same as quantities. */
export async function addDiscrepancySplit(
  userId: string,
  boxLineId: string,
  reason: DiscrepancyReason,
  qty: number
) {
  const line = await prisma.receivingBoxLine.findUnique({
    where: { id: boxLineId },
    include: { box: { include: { to: true } }, discrepancySplits: true },
  });
  if (!line) throw new NotFoundError("Box line not found");
  await assertStoreAccess(userId, line.box.to.storeId);

  if (line.box.state === "completed" || line.box.state === "completed_discrepancy") {
    throw new ValidationError("Recount the box before changing its discrepancy breakdown");
  }
  if (qty <= 0) {
    throw new ValidationError("Split quantity must be greater than zero");
  }
  const gap = lineGap(line);
  const alreadySplit = line.discrepancySplits.reduce((sum, s) => sum + s.qty, 0);
  if (alreadySplit + qty > gap) {
    throw new ValidationError(
      `Split quantities cannot exceed the line's gap of ${gap} (already accounted for ${alreadySplit})`
    );
  }

  return prisma.receivingDiscrepancySplit.create({ data: { boxLineId, reason, qty } });
}

export async function removeDiscrepancySplit(userId: string, splitId: string) {
  const split = await prisma.receivingDiscrepancySplit.findUnique({
    where: { id: splitId },
    include: { boxLine: { include: { box: { include: { to: true } } } } },
  });
  if (!split) throw new NotFoundError("Discrepancy split not found");
  await assertStoreAccess(userId, split.boxLine.box.to.storeId);

  if (split.boxLine.box.state === "completed" || split.boxLine.box.state === "completed_discrepancy") {
    throw new ValidationError("Recount the box before changing its discrepancy breakdown");
  }

  await prisma.receivingDiscrepancySplit.delete({ where: { id: splitId } });
}

/**
 * Finish Box: blocks completion until every discrepant line's (scanned !=
 * expected) discrepancy splits sum to exactly its gap. A gap can be
 * explained by more than one reason (e.g. 10 missing + 10 damaged out of a
 * 20-unit shortage) -- no free text, selection only, enforced by the
 * DiscrepancyReason enum at the schema level.
 */
export async function finishBox(userId: string, boxId: string) {
  const box = await getBoxWithAccessCheck(userId, boxId);
  if (box.state === "completed" || box.state === "completed_discrepancy") {
    throw new ValidationError("Box is already completed");
  }

  const incomplete = box.lines.filter((l) => {
    const gap = lineGap(l);
    if (gap === 0) return false;
    const splitTotal = l.discrepancySplits.reduce((sum, s) => sum + s.qty, 0);
    return splitTotal !== gap;
  });
  if (incomplete.length > 0) {
    const names = incomplete
      .map((l) => {
        const gap = lineGap(l);
        const splitTotal = l.discrepancySplits.reduce((sum, s) => sum + s.qty, 0);
        return `${l.product.name} (${splitTotal}/${gap} accounted for)`;
      })
      .join(", ");
    throw new ValidationError(
      `Account for the full discrepancy on every line before finishing this box: ${names}`
    );
  }

  const hasDiscrepancy = box.lines.some((l) => lineGap(l) > 0);
  const newState = hasDiscrepancy ? "completed_discrepancy" : "completed";

  return prisma.$transaction(async (tx) => {
    const updated = await tx.receivingBox.update({
      where: { id: boxId },
      data: { state: newState },
      include: { lines: { include: { product: true, discrepancySplits: true } } },
    });
    await recomputeToState(tx, box.toId);
    return updated;
  });
}

/** Reopens a completed box so items can be recounted, and bumps the
 * recount generation so subsequent scans/log entries are tagged as
 * belonging to this new pass. Does not itself change any line values --
 * subsequent adjustments must go through adjustBoxLineQty so they are
 * captured as corrections. */
export async function recountBox(userId: string, boxId: string) {
  const box = await getBoxWithAccessCheck(userId, boxId);
  if (box.state !== "completed" && box.state !== "completed_discrepancy") {
    throw new ValidationError("Only a completed box can be recounted");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.receivingBox.update({
      where: { id: boxId },
      data: { state: "in_progress", recountGeneration: { increment: 1 } },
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
 * before the line itself is updated. The line's discrepancy splits are
 * cleared -- they were accounting for the old gap, which just changed, so
 * they must be re-entered against the new one before the box can finish. */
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
    await tx.receivingDiscrepancySplit.deleteMany({ where: { boxLineId } });
    return tx.receivingBoxLine.update({
      where: { id: boxLineId },
      data: { scannedQty: newScannedQty },
      include: { discrepancySplits: true },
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

/** Scan log for a TO, matching the WMS export format
 * (TO_Number/Box/Item_No/SKU_Name/Brand_Name/Expiry_Date/Barcode/
 * Scan_Time/Emp_ID/Result/Recount_ID/Note). Every attempt, not just
 * successful ones. */
export async function getScanLog(userId: string, toId: string) {
  const to = await prisma.receivingTO.findUnique({ where: { id: toId } });
  if (!to) throw new NotFoundError("Shipment not found");
  await assertStoreAccess(userId, to.storeId);

  return prisma.receivingScanEvent.findMany({
    where: { toId },
    include: {
      to: true,
      box: true,
      product: true,
      scannedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { scannedAt: "asc" },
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
