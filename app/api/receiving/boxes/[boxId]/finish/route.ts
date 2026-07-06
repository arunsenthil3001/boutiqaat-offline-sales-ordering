import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { finishBox } from "@/lib/receiving";

export const POST = withApiUser<{ params: Promise<{ boxId: string }> }>(async (userId, _req, ctx) => {
  const { boxId } = await ctx.params;
  const box = await finishBox(userId, boxId);
  return NextResponse.json(box);
});
