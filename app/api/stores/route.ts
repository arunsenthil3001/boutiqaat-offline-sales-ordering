import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAllowedStoreIds } from "@/lib/store-access";
import { withApiUser } from "@/lib/api-helpers";

// Every store_id dropdown in the app should be populated from this
// endpoint -- it is the one place that applies the Module 3 hard filter.
export const GET = withApiUser(async (userId) => {
  const allowedStoreIds = await getAllowedStoreIds(userId);
  const stores = await prisma.store.findMany({
    where: { id: { in: allowedStoreIds }, active: true },
    orderBy: { name: "asc" },
  });
  return NextResponse.json(stores);
});
