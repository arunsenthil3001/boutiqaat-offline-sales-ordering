import { describe, expect, it } from "vitest";
import {
  addRequestLine,
  confirmReplenishmentRequestWithExcel,
  createReplenishmentRequest,
  submitReplenishmentRequest,
} from "@/lib/replenishment";
import { StoreAccessDeniedError } from "@/lib/store-access";
import { ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { makeProduct, makeStore, makeUser, grantAccess } from "./helpers";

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

  it("confirms via the WMS excel rows: confirmedQty = count of matching rows per SKU", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct({ tracking: "none" });
    const watch = await makeProduct({ tracking: "serial" });

    const request = await draftWithLines(user, store, [
      { productId: shirt.id, requestedQty: 5 },
      { productId: watch.id, requestedQty: 2 },
    ]);
    await submitReplenishmentRequest(user.id, request.id);

    const { request: confirmed } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: shirt.sku, lotSerial: null },
      { sku: shirt.sku, lotSerial: null },
      { sku: shirt.sku, lotSerial: null },
      { sku: watch.sku, lotSerial: "SN-1" },
      { sku: watch.sku, lotSerial: "SN-2" },
    ]);

    expect(confirmed.state).toBe("confirmed");
    const shirtLine = confirmed.lines.find((l) => l.productId === shirt.id)!;
    const watchLine = confirmed.lines.find((l) => l.productId === watch.id)!;
    expect(shirtLine.confirmedQty).toBe(3); // short by 2 vs requested 5 -- visible gap
    expect(watchLine.confirmedQty).toBe(2); // fully matched
  });

  it("auto-creates a receiving TO with box lines grouped by product+lot_serial", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const watch = await makeProduct({ tracking: "serial" });

    const request = await draftWithLines(user, store, [{ productId: watch.id, requestedQty: 2 }]);
    await submitReplenishmentRequest(user.id, request.id);
    const { to } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: watch.sku, lotSerial: "SN-1" },
      { sku: watch.sku, lotSerial: "SN-2" },
    ]);

    const created = await prisma.receivingTO.findUnique({
      where: { id: to.id },
      include: { boxes: { include: { lines: true } } },
    });
    expect(created?.requestId).toBe(request.id);
    expect(created?.storeId).toBe(store.id);
    const lines = created!.boxes[0].lines;
    expect(lines).toHaveLength(2); // two distinct serials -> two separate lines
    expect(lines.every((l) => l.expectedQty === 1)).toBe(true);
    expect(new Set(lines.map((l) => l.lotSerial))).toEqual(new Set(["SN-1", "SN-2"]));
  });

  it("groups units sharing the same lot into one box line with expectedQty = count", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const perfume = await makeProduct({ tracking: "lot" });

    const request = await draftWithLines(user, store, [{ productId: perfume.id, requestedQty: 3 }]);
    await submitReplenishmentRequest(user.id, request.id);
    const { to } = await confirmReplenishmentRequestWithExcel(user.id, request.id, [
      { sku: perfume.sku, lotSerial: "LOT-4" },
      { sku: perfume.sku, lotSerial: "LOT-4" },
      { sku: perfume.sku, lotSerial: "LOT-4" },
    ]);

    const created = await prisma.receivingTO.findUnique({
      where: { id: to.id },
      include: { boxes: { include: { lines: true } } },
    });
    const lines = created!.boxes[0].lines;
    expect(lines).toHaveLength(1);
    expect(lines[0].expectedQty).toBe(3);
    expect(lines[0].lotSerial).toBe("LOT-4");
  });

  it("rejects confirmation when the excel is missing rows for a requested line", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct();
    const watch = await makeProduct();

    const request = await draftWithLines(user, store, [
      { productId: shirt.id, requestedQty: 5 },
      { productId: watch.id, requestedQty: 2 },
    ]);
    await submitReplenishmentRequest(user.id, request.id);

    await expect(
      confirmReplenishmentRequestWithExcel(user.id, request.id, [{ sku: shirt.sku, lotSerial: null }])
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects confirmation when the excel references an unknown SKU", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const shirt = await makeProduct();

    const request = await draftWithLines(user, store, [{ productId: shirt.id, requestedQty: 1 }]);
    await submitReplenishmentRequest(user.id, request.id);

    await expect(
      confirmReplenishmentRequestWithExcel(user.id, request.id, [{ sku: "SKU-DOES-NOT-EXIST", lotSerial: null }])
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
