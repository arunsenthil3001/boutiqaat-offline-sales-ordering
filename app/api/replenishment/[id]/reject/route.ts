import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { rejectReplenishmentRequest } from "@/lib/replenishment";

export const POST = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, _req, ctx) => {
  const { id } = await ctx.params;
  const request = await rejectReplenishmentRequest(userId, id);
  return NextResponse.json(request);
});
