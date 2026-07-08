import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  addDiscrepancySplit,
  adjustBoxLineQty,
  finishBox,
  getBoxLineCorrections,
  getScanLog,
  recountBox,
  scanItem,
} from "@/lib/receiving";
import { ValidationError } from "@/lib/errors";
import { makeProduct, makeStore, makeUser, grantAccess } from "./helpers";

async function makeShippedTo(
  storeId: string,
  boxLines: { productId: string; expectedQty: number; lotSerial?: string }[]
) {
  return prisma.receivingTO.create({
    data: {
      name: `TEST-TO-${Date.now()}-${Math.random()}`,
      storeId,
      state: "shipped",
      boxes: {
        create: [{ boxCode: "BOX-1", state: "not_started", lines: { create: boxLines } }],
      },
    },
    include: { boxes: { include: { lines: true } } },
  });
}

describe("Module 2: receiving scan flow", () => {
  it("blocks scanning a barcode not expected in the box and logs it in the scan log", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const expected = await makeProduct();
    const unexpected = await makeProduct();
    const to = await makeShippedTo(store.id, [{ productId: expected.id, expectedQty: 5 }]);
    const box = to.boxes[0];

    await expect(scanItem(user.id, box.id, unexpected.sku)).rejects.toBeInstanceOf(ValidationError);

    const events = await getScanLog(user.id, to.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ barcode: unexpected.sku, result: "unexpected", recountGeneration: 1 });
  });

  it("blocks scanning past expected quantity and logs it as already_complete", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const to = await makeShippedTo(store.id, [{ productId: product.id, expectedQty: 1 }]);
    const box = to.boxes[0];

    await scanItem(user.id, box.id, product.sku);
    await expect(scanItem(user.id, box.id, product.sku)).rejects.toThrow(
      "Already at expected quantity for this line."
    );

    const events = await getScanLog(user.id, to.id);
    expect(events.map((e) => e.result)).toEqual(["ok", "already_complete"]);
  });

  it("fills the first not-yet-complete line when a product has multiple lot/serial lines", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct({ tracking: "serial" });
    // Two box lines for the same product, one per expected serial (this is
    // how confirmReplenishmentRequestWithExcel generates lines for
    // serial-tracked products -- carried-forward expected lot/serial, not
    // typed in during the scan).
    const to = await makeShippedTo(store.id, [
      { productId: product.id, expectedQty: 1, lotSerial: "SN-1" },
      { productId: product.id, expectedQty: 1, lotSerial: "SN-2" },
    ]);
    const box = to.boxes[0];

    const first = await scanItem(user.id, box.id, product.sku);
    expect(first.scannedQty).toBe(1);
    const second = await scanItem(user.id, box.id, product.sku);
    expect(second.id).not.toBe(first.id); // the other line, now also filled
    expect(second.scannedQty).toBe(1);

    await expect(scanItem(user.id, box.id, product.sku)).rejects.toThrow(
      "Already at expected quantity for this line."
    );
  });

  it("blocks Finish Box until the full discrepancy gap is accounted for across multiple reasons", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const to = await makeShippedTo(store.id, [{ productId: product.id, expectedQty: 100 }]);
    const box = to.boxes[0];
    const line = box.lines[0];

    for (let i = 0; i < 80; i++) {
      await scanItem(user.id, box.id, product.sku);
    }
    // scannedQty=80, gap=20

    await expect(finishBox(user.id, box.id)).rejects.toThrow(/Account for the full discrepancy/);

    await addDiscrepancySplit(user.id, line.id, "missing", 10);
    await expect(finishBox(user.id, box.id)).rejects.toThrow(/Account for the full discrepancy/);

    await addDiscrepancySplit(user.id, line.id, "damaged", 10);
    const finished = await finishBox(user.id, box.id);
    expect(finished.state).toBe("completed_discrepancy");

    const updatedTo = await prisma.receivingTO.findUniqueOrThrow({ where: { id: to.id } });
    expect(updatedTo.state).toBe("completed_with_discrepancy");
  });

  it("rejects a discrepancy split that would exceed the line's remaining gap", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const to = await makeShippedTo(store.id, [{ productId: product.id, expectedQty: 5 }]);
    const box = to.boxes[0];
    const line = box.lines[0];

    await scanItem(user.id, box.id, product.sku); // scannedQty=1, gap=4

    await addDiscrepancySplit(user.id, line.id, "missing", 3);
    await expect(addDiscrepancySplit(user.id, line.id, "damaged", 2)).rejects.toBeInstanceOf(ValidationError);
  });

  it("recount: blocks adjustment before recount, logs an append-only correction after, and clears stale splits", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    const product = await makeProduct();
    const to = await makeShippedTo(store.id, [{ productId: product.id, expectedQty: 2 }]);
    const box = to.boxes[0];
    const line = box.lines[0];

    await scanItem(user.id, box.id, product.sku);
    await scanItem(user.id, box.id, product.sku); // matches expected, no reason needed
    const finished = await finishBox(user.id, box.id);
    expect(finished.state).toBe("completed");

    await expect(adjustBoxLineQty(user.id, line.id, 1, "damaged")).rejects.toThrow(/Recount/);

    const reopened = await recountBox(user.id, box.id);
    expect(reopened.state).toBe("in_progress");
    expect(reopened.recountGeneration).toBe(2);

    const adjusted = await adjustBoxLineQty(user.id, line.id, 1, "damaged");
    expect(adjusted.scannedQty).toBe(1);
    expect(adjusted.discrepancySplits).toHaveLength(0); // cleared, must be re-entered

    const corrections = await getBoxLineCorrections(user.id, line.id);
    expect(corrections).toHaveLength(1);
    expect(corrections[0]).toMatchObject({ previousScannedQty: 2, newScannedQty: 1, reason: "damaged" });
  });
});
