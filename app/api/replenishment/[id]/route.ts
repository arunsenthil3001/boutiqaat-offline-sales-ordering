import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { getReplenishmentRequest } from "@/lib/replenishment";

export const GET = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, _req, ctx) => {
  const { id } = await ctx.params;
  const request = await getReplenishmentRequest(userId, id);
  return NextResponse.json(request);
});
