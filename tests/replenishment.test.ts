import { describe, expect, it } from "vitest";
import {
  addRequestLine,
  confirmReplenishmentRequest,
  createReplenishmentRequest,
} from "@/lib/replenishment";
import { StoreAccessDeniedError } from "@/lib/store-access";
import { ValidationError } from "@/lib/errors";
import { makeProduct, makeStore, makeUser, grantAccess } from "./helpers";

describe("Module 1: replenishment requests", () => {
  it("caps confirmed_qty at available stock with no backorder (MOCK OFS check)", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const plentiful = await makeProduct({ qtyAvailable: 50 });
    const scarce = await makeProduct({ qtyAvailable: 3 });

    const request = await createReplenishmentRequest(user.id, store.id);
    await addRequestLine(user.id, request.id, { productId: plentiful.id, requestedQty: 10 });
    await addRequestLine(user.id, request.id, { productId: scarce.id, requestedQty: 10 });

    const confirmed = await confirmReplenishmentRequest(user.id, request.id);

    expect(confirmed.state).toBe("confirmed");
    const plentifulLine = confirmed.lines.find((l) => l.productId === plentiful.id)!;
    const scarceLine = confirmed.lines.find((l) => l.productId === scarce.id)!;
    expect(plentifulLine.confirmedQty).toBe(10); // fully covered
    expect(scarceLine.confirmedQty).toBe(3); // capped, no backorder above available
  });

  it("does not deduct from Product.qtyAvailable on confirm (documented simplification)", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct({ qtyAvailable: 20 });

    const request = await createReplenishmentRequest(user.id, store.id);
    await addRequestLine(user.id, request.id, { productId: product.id, requestedQty: 5 });
    await confirmReplenishmentRequest(user.id, request.id);

    const { prisma } = await import("@/lib/prisma");
    const reloaded = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(reloaded.qtyAvailable).toBe(20);
  });

  it("rejects creating a request for a store the user cannot access", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await expect(createReplenishmentRequest(user.id, store.id)).rejects.toBeInstanceOf(
      StoreAccessDeniedError
    );
  });

  it("refuses to confirm a request with no lines", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const request = await createReplenishmentRequest(user.id, store.id);
    await expect(confirmReplenishmentRequest(user.id, request.id)).rejects.toBeInstanceOf(
      ValidationError
    );
  });
});
