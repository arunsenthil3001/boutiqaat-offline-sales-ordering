import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { randomUUID } from "node:crypto";

/** Test fixtures use random suffixes so parallel/repeated runs don't collide;
 * nothing here relies on a clean database. */
export async function makeStore(name = "Test Store") {
  const suffix = randomUUID().slice(0, 8);
  return prisma.store.create({ data: { code: `T${suffix}`, name: `${name} ${suffix}` } });
}

export async function makeUser(opts: { isSuperuser?: boolean } = {}) {
  const suffix = randomUUID().slice(0, 8);
  return prisma.user.create({
    data: {
      email: `test-${suffix}@example.test`,
      name: `Test User ${suffix}`,
      passwordHash: await hashPassword("irrelevant"),
      isSuperuser: opts.isSuperuser ?? false,
    },
  });
}

export async function grantAccess(userId: string, storeId: string, ticketReference = "TEST-TICKET") {
  return prisma.storeAccess.create({ data: { userId, storeId, ticketReference } });
}

export async function makeProduct(opts: { tracking?: "none" | "lot" | "serial"; qtyAvailable?: number } = {}) {
  const suffix = randomUUID().slice(0, 8);
  return prisma.product.create({
    data: {
      sku: `SKU-TEST-${suffix}`,
      name: `Test Product ${suffix}`,
      tracking: opts.tracking ?? "none",
      qtyAvailable: opts.qtyAvailable ?? 100,
    },
  });
}
