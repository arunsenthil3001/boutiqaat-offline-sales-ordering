import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { computeToSummary, getReceivingTO } from "@/lib/receiving";

export const GET = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, _req, ctx) => {
  const { id } = await ctx.params;
  const to = await getReceivingTO(userId, id);
  return NextResponse.json({ ...to, summary: computeToSummary(to) });
});
