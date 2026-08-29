import { describe, expect, it } from "vitest";
import {
  addRequestLine,
  addRequestLinesBulk,
  confirmReplenishmentRequestWithExcel,
  createReplenishmentRequest,
  deleteReplenishmentRequest,
  submitReplenishmentRequest,
} from "@/lib/replenishment";
import { StoreAccessDeniedError } from "@/lib/store-access";
import { ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { makeProduct, makeStore, makeUser, grantAccess } from "./helpers";
import { randomUUID } from "node:crypto";

async function draftWithLines(
  user: { id: string },
  store: { id: string },
  lines: { productId: string; requestedQty: number }[]
) {
  const request = await createReplenishmentRequest(user.id, store.id);
  for (const line of lines) {
    await addRequestLine(user.id, request.id, line);
  }
  return request;
}

function toNumber() {
  return `KTO-TEST-${randomUUID().slice(0, 8)}`;
}

describe("Module 1: replenishment requests", () => {
  it("submit locks requestedQty in and leaves confirmedQty at zero", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();

    const request = await draftWithLines(user, store, [{ productId: product.id, requestedQty: 10 }]);
    const submitted = await submitReplenishmentRequest(user.id, request.id);

    expect(submitted.state).toBe("submitted");
    expect(submitted.lines[0].confirmedQty).toBe(0);
  });

  it("refuses to submit a request with no lines", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const request = await createReplenishmentRequest(user.id, store.id);
    await expect(submitReplenishmentRequest(user.id, request.id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("deletes a draft request outright", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const request = await createReplenishmentRequest(user.id, store.id);

    await deleteReplenishmentRequest(user.id, request.id);

    await expect(prisma.replenishmentRequest.findUniqueOrThrow({ where: { id: request.id } })).rejects.toThrow();
  });

  it("refuses to delete a request once it's been submitted", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const request = await draftWithLines(user, store, [{ productId: product.id, requestedQty: 1 }]);
    await submitReplenishmentRequest(user.id, request.id);

    await expect(deleteReplenishmentRequest(user.id, request.id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("bulk-adds lines from a sku/qty file, merging into an existing line rather than duplicating it", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct();
    const watch = await makeProduct();

    const request = await createReplenishmentRequest(user.id, store.id);
    await addRequestLine(user.id, request.id, { productId: shirt.id, requestedQty: 10 });

    const lines = await addRequestLinesBulk(user.id, request.id, [
      { sku: shirt.sku, qty: 5, uploaderId: null }, // merges into the existing line: 10 + 5
      { sku: watch.sku, qty: 3, uploaderId: null }, // creates a new line
    ]);

    const shirtLine = lines.find((l) => l.productId === shirt.id)!;
    const watchLine = lines.find((l) => l.productId === watch.id)!;
    expect(shirtLine.requestedQty).toBe(15);
    expect(watchLine.requestedQty).toBe(3);
  });

  it("rejects a bulk-upload whose uploader_id doesn't match the authenticated session", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const request = await createReplenishmentRequest(user.id, store.id);

    await expect(
      addRequestLinesBulk(user.id, request.id, [
        { sku: product.sku, qty: 1, uploaderId: "someone-else@example.com" },
      ])
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a bulk-upload referencing an unknown SKU", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const request = await createReplenishmentRequest(user.id, store.id);

    await expect(
      addRequestLinesBulk(user.id, request.id, [{ sku: "SKU-DOES-NOT-EXIST", qty: 1, uploaderId: null }])
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("confirms via the WMS excel rows: confirmedQty = sum of QTY per SKU (real format has an explicit qty column)", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct({ tracking: "none" });
    const watch = await makeProduct({ tracking: "serial" });
    const to = toNumber();

    const request = await draftWithLines(user, store, [
      { productId: shirt.id, requestedQty: 5 },
      { productId: watch.id, requestedQty: 2 },
    ]);
    await submitReplenishmentRequest(user.id, request.id);

    // A lot-tracked line: one row, QTY=3 (not three separate rows).
    const { request: confirmed } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: shirt.sku, barcode: null, qty: 3, box: "BOX_001", transferOrderNo: to, expiryDate: null, brand: null },
      { sku: watch.sku, barcode: `${watch.sku}_SN-1`, qty: 2, box: "BOX_001", transferOrderNo: to, expiryDate: null, brand: null },
    ]);

    expect(confirmed.state).toBe("confirmed");
    const shirtLine = confirmed.lines.find((l) => l.productId === shirt.id)!;
    const watchLine = confirmed.lines.find((l) => l.productId === watch.id)!;
    expect(shirtLine.confirmedQty).toBe(3); // short by 2 vs requested 5 -- visible gap
    expect(watchLine.confirmedQty).toBe(2); // fully matched
  });

  it("auto-creates a receiving TO named with the real WMS transfer order number", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const watch = await makeProduct({ tracking: "serial" });
    const to = toNumber();

    const request = await draftWithLines(user, store, [{ productId: watch.id, requestedQty: 2 }]);
    await submitReplenishmentRequest(user.id, request.id);
    const { tos } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: watch.sku, barcode: `${watch.sku}_SN-1`, qty: 1, box: "BOX_001", transferOrderNo: to, expiryDate: null, brand: null },
      { sku: watch.sku, barcode: `${watch.sku}_SN-2`, qty: 1, box: "BOX_001", transferOrderNo: to, expiryDate: null, brand: null },
    ]);

    expect(tos).toHaveLength(1);
    expect(tos[0].name).toBe(to); // real WMS number, not a generated TO-XXXXX
    const created = await prisma.receivingTO.findUnique({
      where: { id: tos[0].id },
      include: { boxes: { include: { lines: true } } },
    });
    expect(created?.requestId).toBe(request.id);
    expect(created?.storeId).toBe(store.id);
    expect(created?.boxes).toHaveLength(1);
    expect(created?.boxes[0].boxCode).toBe("BOX_001");
    const lines = created!.boxes[0].lines;
    expect(lines).toHaveLength(2); // two distinct serial barcodes -> two separate lines
    expect(lines.every((l) => l.expectedQty === 1)).toBe(true);
    expect(new Set(lines.map((l) => l.lotSerial))).toEqual(
      new Set([`${watch.sku}_SN-1`, `${watch.sku}_SN-2`])
    );
  });

  it("splits rows across multiple boxes and multiple TOs when the excel spans them", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct({ tracking: "none" });
    const toA = toNumber();
    const toB = toNumber();

    const request = await draftWithLines(user, store, [{ productId: product.id, requestedQty: 10 }]);
    await submitReplenishmentRequest(user.id, request.id);
    const { tos } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: product.sku, barcode: null, qty: 3, box: "BOX_001", transferOrderNo: toA, expiryDate: null, brand: null },
      { sku: product.sku, barcode: null, qty: 4, box: "BOX_002", transferOrderNo: toA, expiryDate: null, brand: null },
      { sku: product.sku, barcode: null, qty: 3, box: "BOX_001", transferOrderNo: toB, expiryDate: null, brand: null },
    ]);

    expect(tos).toHaveLength(2);
    const foundA = tos.find((t) => t.name === toA)!;
    const foundB = tos.find((t) => t.name === toB)!;
    const loadedA = await prisma.receivingTO.findUnique({ where: { id: foundA.id }, include: { boxes: true } });
    const loadedB = await prisma.receivingTO.findUnique({ where: { id: foundB.id }, include: { boxes: true } });
    expect(loadedA?.boxes).toHaveLength(2); // BOX_001 + BOX_002
    expect(loadedB?.boxes).toHaveLength(1);
  });

  it("captures expiry date on the auto-created box line", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const to = toNumber();
    const expiry = new Date("2026-12-31T00:00:00.000Z");

    const request = await draftWithLines(user, store, [{ productId: product.id, requestedQty: 1 }]);
    await submitReplenishmentRequest(user.id, request.id);
    const { tos } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: product.sku, barcode: null, qty: 1, box: "BOX_001", transferOrderNo: to, expiryDate: expiry, brand: null },
    ]);

    const created = await prisma.receivingTO.findUnique({
      where: { id: tos[0].id },
      include: { boxes: { include: { lines: true } } },
    });
    expect(created?.boxes[0].lines[0].expiryDate?.toISOString()).toBe(expiry.toISOString());
  });

  it("rejects confirmation when the excel is missing rows for a requested line", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct();
    const watch = await makeProduct();
    const to = toNumber();

    const request = await draftWithLines(user, store, [
      { productId: shirt.id, requestedQty: 5 },
      { productId: watch.id, requestedQty: 2 },
    ]);
    await submitReplenishmentRequest(user.id, request.id);

    await expect(
      confirmReplenishmentRequestWithExcel(user.id, request.id, [
        { sku: shirt.sku, barcode: null, qty: 5, box: "BOX_001", transferOrderNo: to, expiryDate: null, brand: null },
      ])
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects confirmation when the excel references an unknown SKU", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct();
    const to = toNumber();

    const request = await draftWithLines(user, store, [{ productId: shirt.id, requestedQty: 1 }]);
    await submitReplenishmentRequest(user.id, request.id);

    await expect(
      confirmReplenishmentRequestWithExcel(user.id, request.id, [
        { sku: "SKU-DOES-NOT-EXIST", barcode: null, qty: 1, box: "BOX_001", transferOrderNo: to, expiryDate: null, brand: null },
      ])
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects creating a request for a store the user cannot access", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await expect(createReplenishmentRequest(user.id, store.id)).rejects.toBeInstanceOf(
      StoreAccessDeniedError
    );
  });
});
