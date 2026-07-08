import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { removeDiscrepancySplit } from "@/lib/receiving";

export const DELETE = withApiUser<{ params: Promise<{ splitId: string }> }>(async (userId, _req, ctx) => {
  const { splitId } = await ctx.params;
  await removeDiscrepancySplit(userId, splitId);
  return NextResponse.json({ ok: true });
});
