import { prisma } from "@/lib/prisma";
import type { Prisma, PrismaClient } from "@prisma/client";

type TxClient = Prisma.TransactionClient | PrismaClient;

/** Generates e.g. REQ-00001, TO-00001. Uses an upsert inside the caller's
 * transaction so the counter increment is atomic with the record it names. */
export async function nextSequence(
  db: TxClient,
  key: string,
  prefix: string,
  pad = 5
): Promise<string> {
  const counter = await db.counter.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${prefix}-${String(counter.value).padStart(pad, "0")}`;
}

export { prisma };
