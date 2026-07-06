import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { confirmReplenishmentRequest } from "@/lib/replenishment";

export const POST = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, _req, ctx) => {
  const { id } = await ctx.params;
  const request = await confirmReplenishmentRequest(userId, id);
  return NextResponse.json(request);
});
