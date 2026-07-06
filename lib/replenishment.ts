import { prisma } from "@/lib/prisma";
import { nextSequence } from "@/lib/sequence";
import { assertStoreAccess, getAllowedStoreIds } from "@/lib/store-access";
import { NotFoundError, ValidationError } from "@/lib/errors";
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
 * MOCK: replace with real API call to OFS.
 *
 * In production, confirmed_qty and the FIFO/FEFO capping decision come from
 * a real-time OFS stock validation call. Here we simulate it by reading the
 * local Product.qtyAvailable snapshot and capping to it.
 */
function mockOfsStockCheck(requestedQty: number, qtyAvailable: number): number {
  // No backorder: confirmed quantity never exceeds what is reported available.
  return Math.min(requestedQty, Math.max(qtyAvailable, 0));
}

/**
 * action_confirm(): runs the (mocked) stock check for every line, caps
 * confirmed_qty at available stock with no backorder, and moves the
 * request to `confirmed`.
 *
 * Known simplification vs. real OFS behavior: this does NOT reserve or
 * deduct from Product.qtyAvailable. The real OFS deducts from sellable
 * stock at approval time; doing that here would require a proper
 * reservation/unreservation mechanism (e.g. on reject or line edits) which
 * is out of scope for this prototype. Confirmed quantities are therefore
 * informational only until a reservation mechanism is added.
 */
export async function confirmReplenishmentRequest(userId: string, requestId: string) {
  const request = await getReplenishmentRequest(userId, requestId);
  if (request.state !== "draft") {
    throw new ValidationError("Only draft requests can be confirmed");
  }
  if (request.lines.length === 0) {
    throw new ValidationError("Add at least one line before confirming");
  }

  return prisma.$transaction(async (tx) => {
    // state transitions through `submitted` on its way to `confirmed`,
    // mirroring the draft -> submitted -> confirmed flow from the spec.
    await tx.replenishmentRequest.update({
      where: { id: requestId },
      data: { state: "submitted" },
    });

    for (const line of request.lines) {
      const confirmedQty = mockOfsStockCheck(line.requestedQty, line.product.qtyAvailable);
      await tx.replenishmentRequestLine.update({
        where: { id: line.id },
        data: { confirmedQty },
      });
    }

    return tx.replenishmentRequest.update({
      where: { id: requestId },
      data: { state: "confirmed" },
      include: { store: true, lines: { include: { product: true } } },
    });
  });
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
