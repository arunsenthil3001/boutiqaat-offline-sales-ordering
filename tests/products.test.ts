import { describe, expect, it } from "vitest";
import { uploadProductCatalog } from "@/lib/products";
import { ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "node:crypto";

function sku() {
  return `SKU-CAT-${randomUUID().slice(0, 8)}`;
}

describe("Product catalog upload", () => {
  it("creates a new SKU from the uploaded rows", async () => {
    const skuId = sku();
    const [product] = await uploadProductCatalog([
      { sku: skuId, name: "Widget", brand: "Acme", tracking: "lot" },
    ]);
    expect(product).toMatchObject({ sku: skuId, name: "Widget", brand: "Acme", tracking: "lot" });
  });

  it("updates an existing SKU's name/brand/tracking rather than duplicating it", async () => {
    const skuId = sku();
    await uploadProductCatalog([{ sku: skuId, name: "Original Name", brand: null, tracking: "none" }]);
    await uploadProductCatalog([{ sku: skuId, name: "Updated Name", brand: "NewBrand", tracking: "serial" }]);

    const matches = await prisma.product.findMany({ where: { sku: skuId } });
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ name: "Updated Name", brand: "NewBrand", tracking: "serial" });
  });

  it("rejects an empty upload", async () => {
    await expect(uploadProductCatalog([])).rejects.toBeInstanceOf(ValidationError);
  });
});
