import type { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

/**
 * Idempotent demo-data seeding, shared by prisma/seed.ts (CLI) and the
 * protected /api/admin/seed route (for environments where the DB connection
 * string can't easily be pulled out to run the CLI script locally, e.g. a
 * Vercel-managed Neon database with a write-only Sensitive env var).
 */
export async function seedDemoData(prisma: PrismaClient) {
  const passwordHash = await bcrypt.hash("password123", 10);
  const adminPasswordHash = await bcrypt.hash("admin123", 10);

  // Farwaniya is created but never granted to anyone below -- it exists to
  // prove the store-scoping filter (it should never appear in any list/dropdown).
  const [salmiya, hawally] = await Promise.all([
    prisma.store.upsert({
      where: { code: "SALM" },
      update: {},
      create: { code: "SALM", name: "Salmiya Store" },
    }),
    prisma.store.upsert({
      where: { code: "HAWL" },
      update: {},
      create: { code: "HAWL", name: "Hawally Store" },
    }),
    prisma.store.upsert({
      where: { code: "FARW" },
      update: {},
      create: { code: "FARW", name: "Farwaniya Store" },
    }),
  ]);

  const admin = await prisma.user.upsert({
    where: { email: "admin@boutiqaat.test" },
    update: {},
    create: {
      email: "admin@boutiqaat.test",
      name: "Admin",
      passwordHash: adminPasswordHash,
      isSuperuser: true,
    },
  });

  const salmiyaUser = await prisma.user.upsert({
    where: { email: "salmiya.user@boutiqaat.test" },
    update: {},
    create: { email: "salmiya.user@boutiqaat.test", name: "Salmiya Store User", passwordHash },
  });

  const hawallyUser = await prisma.user.upsert({
    where: { email: "hawally.user@boutiqaat.test" },
    update: {},
    create: { email: "hawally.user@boutiqaat.test", name: "Hawally Store User", passwordHash },
  });

  await prisma.user.upsert({
    where: { email: "noaccess.user@boutiqaat.test" },
    update: {},
    create: { email: "noaccess.user@boutiqaat.test", name: "No Access User", passwordHash },
  });

  async function grantAccess(userId: string, storeId: string, ticketReference: string) {
    const existing = await prisma.storeAccess.findFirst({ where: { userId, storeId } });
    if (existing) return existing;
    return prisma.storeAccess.create({ data: { userId, storeId, ticketReference } });
  }

  await grantAccess(salmiyaUser.id, salmiya.id, "TICKET-1001");
  await grantAccess(hawallyUser.id, hawally.id, "TICKET-1002");
  await grantAccess(admin.id, salmiya.id, "TICKET-1000");
  await grantAccess(admin.id, hawally.id, "TICKET-1000");

  const [shoe, shirt, watch, perfume] = await Promise.all([
    prisma.product.upsert({
      where: { sku: "SKU-SHOE-001" },
      update: {},
      create: { sku: "SKU-SHOE-001", name: "Running Shoe - Black 42", brand: "Northline", tracking: "none", qtyAvailable: 15 },
    }),
    prisma.product.upsert({
      where: { sku: "SKU-SHIRT-002" },
      update: {},
      create: { sku: "SKU-SHIRT-002", name: "Cotton T-Shirt - M", brand: "Basicwear", tracking: "none", qtyAvailable: 40 },
    }),
    prisma.product.upsert({
      where: { sku: "SKU-WATCH-003" },
      update: {},
      create: { sku: "SKU-WATCH-003", name: "Smart Watch", brand: "Chronotech", tracking: "serial", qtyAvailable: 5 },
    }),
    prisma.product.upsert({
      where: { sku: "SKU-PERFUME-004" },
      update: {},
      create: { sku: "SKU-PERFUME-004", name: "Perfume 100ml", brand: "Maison Aroma", tracking: "lot", qtyAvailable: 8 },
    }),
  ]);

  const existingReq = await prisma.replenishmentRequest.findUnique({ where: { name: "REQ-00001" } });
  if (!existingReq) {
    await prisma.replenishmentRequest.create({
      data: {
        name: "REQ-00001",
        storeId: salmiya.id,
        createdById: salmiyaUser.id,
        state: "draft",
        lines: {
          create: [
            { productId: shoe.id, requestedQty: 10, priorityWeight: "combined" },
            { productId: shirt.id, requestedQty: 50, priorityWeight: "offline_only" },
            { productId: watch.id, requestedQty: 8, priorityWeight: "combined" },
          ],
        },
      },
    });
  }
  await prisma.counter.upsert({
    where: { key: "replenishment_request" },
    update: {},
    create: { key: "replenishment_request", value: 1 },
  });

  const existingTo1 = await prisma.receivingTO.findUnique({ where: { name: "TO-00001" } });
  if (!existingTo1) {
    await prisma.receivingTO.create({
      data: {
        name: "TO-00001",
        storeId: salmiya.id,
        state: "shipped",
        boxes: {
          create: [
            {
              boxCode: "BOX-1",
              state: "not_started",
              lines: {
                create: [
                  { productId: shoe.id, expectedQty: 10 },
                  { productId: shirt.id, expectedQty: 20 },
                ],
              },
            },
            {
              boxCode: "BOX-2",
              state: "not_started",
              lines: {
                create: [
                  { productId: watch.id, expectedQty: 3 },
                  { productId: perfume.id, expectedQty: 5 },
                ],
              },
            },
          ],
        },
      },
    });
  }

  const existingTo2 = await prisma.receivingTO.findUnique({ where: { name: "TO-00002" } });
  if (!existingTo2) {
    const to2 = await prisma.receivingTO.create({
      data: {
        name: "TO-00002",
        storeId: hawally.id,
        state: "completed_with_discrepancy",
        boxes: {
          create: [
            {
              boxCode: "BOX-1",
              state: "completed_discrepancy",
              lines: {
                create: [
                  {
                    productId: shoe.id,
                    expectedQty: 5,
                    scannedQty: 4,
                  },
                ],
              },
            },
          ],
        },
      },
      include: { boxes: { include: { lines: true } } },
    });
    const boxLine = to2.boxes[0].lines[0];
    await prisma.receivingCorrection.create({
      data: {
        boxLineId: boxLine.id,
        previousScannedQty: 3,
        newScannedQty: 4,
        reason: "miscount",
        correctedById: hawallyUser.id,
      },
    });
    // The 1-unit shortage (expected 5, scanned 4) was classified as damaged.
    await prisma.receivingDiscrepancySplit.create({
      data: { boxLineId: boxLine.id, reason: "damaged", qty: 1 },
    });
  }

  await prisma.counter.upsert({
    where: { key: "receiving_to" },
    update: {},
    create: { key: "receiving_to", value: 2 },
  });
}
