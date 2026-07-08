import { cache } from "react";
import { prisma } from "@/lib/prisma";

/**
 * Module 3: store scoping.
 *
 * This is the single source of truth for "which stores can this user see".
 * Every store_id dropdown/list/filter in Module 1 (replenishment) and
 * Module 2 (receiving) must call this rather than re-deriving the rule, so
 * there is exactly one place that decides access.
 *
 * A store is visible to a user only if an *active* boutiqaat.store.access
 * row exists for them. This is a hard filter (never a soft warning): callers
 * are expected to use the result as an allow-list in every query/domain,
 * and to 403 on any attempt to read/write a store outside it.
 *
 * Wrapped in React's cache() because it's routinely called multiple times
 * per request (once directly by a page for a store filter dropdown, again
 * inside listReplenishmentRequests/listReceivingTOs, again inside
 * assertStoreAccess) -- on serverless Postgres each of those round-trips is
 * real latency, so deduping to one query per request matters.
 */
export const getAllowedStoreIds = cache(async (userId: string): Promise<string[]> => {
  const grants = await prisma.storeAccess.findMany({
    where: { userId, active: true },
    select: { storeId: true },
  });
  return grants.map((g) => g.storeId);
});

export class StoreAccessDeniedError extends Error {
  constructor(storeId: string) {
    super(`You do not have access to store ${storeId}`);
    this.name = "StoreAccessDeniedError";
  }
}

/** Throws StoreAccessDeniedError unless the user has active access to storeId. */
export async function assertStoreAccess(userId: string, storeId: string): Promise<void> {
  const allowed = await getAllowedStoreIds(userId);
  if (!allowed.includes(storeId)) {
    throw new StoreAccessDeniedError(storeId);
  }
}
