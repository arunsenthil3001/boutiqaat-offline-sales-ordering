import { prisma } from "@/lib/prisma";
import { ValidationError } from "@/lib/errors";
import type { ProductCatalogRow } from "@/lib/excel";

export async function listProducts() {
  return prisma.product.findMany({ orderBy: { name: "asc" } });
}

/**
 * Upserts the uploaded SKU master list into the product catalog -- this is
 * what actually populates the SKU dropdown used everywhere else (Module
 * 1's "Add Line", the bulk sku/qty line uploads). A row for a SKU that
 * already exists updates its name/brand/tracking; a new SKU is created.
 * Never deletes -- uploading a shorter list doesn't remove products that
 * are already in use on existing requests/lines.
 */
export async function uploadProductCatalog(rows: ProductCatalogRow[]) {
  if (rows.length === 0) {
    throw new ValidationError("The uploaded file has no rows");
  }

  const bySku = new Map(rows.map((r) => [r.sku, r]));
  return prisma.$transaction(
    [...bySku.values()].map((row) =>
      prisma.product.upsert({
        where: { sku: row.sku },
        update: { name: row.name, brand: row.brand, tracking: row.tracking },
        create: { sku: row.sku, name: row.name, brand: row.brand, tracking: row.tracking },
      })
    )
  );
}
