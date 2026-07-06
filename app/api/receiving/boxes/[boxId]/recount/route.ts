import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { recountBox } from "@/lib/receiving";

export const POST = withApiUser<{ params: Promise<{ boxId: string }> }>(async (userId, _req, ctx) => {
  const { boxId } = await ctx.params;
  const box = await recountBox(userId, boxId);
  return NextResponse.json(box);
});
