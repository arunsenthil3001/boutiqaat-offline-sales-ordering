import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { revokeStoreAccess } from "@/lib/store-access-admin";

export const PATCH = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, _req, ctx) => {
  const { id } = await ctx.params;
  const grant = await revokeStoreAccess(userId, id);
  return NextResponse.json(grant);
});
